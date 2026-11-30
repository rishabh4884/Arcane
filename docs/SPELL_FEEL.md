# Spell feel: first three

**Goal:** Players can tell what their hands did and what changed in combat, even with spell names hidden. Start with three different skills: draw strength (Arcane Bow), interrupt timing (Frostbind), and defensive timing (Aegis).

## Implementation TODOs

- [x] **Arcane Bow — keep the draw clear.** Only the aim marker shows while drawing; the arrow appears on release. Draw strength drives flight, impact sound, damage, and strong-shot knockback. Preserve precision hits and the egg’s per-blow rule.
- [x] **Frostbind — make the break mean freedom.** Keep the initial ice growth. Show a held silhouette for a frozen creature and time the audible, visible fracture to the actual end of its freeze. A boss is slowed rather than encased: show frost on the moving body. A miss can dissipate quickly. Handle re-casts, deaths, and encounter resets without a false thaw cue.
- [x] **Aegis — show what the ward absorbed.** Let the ornate opening settle into a thin ward while shield strength and time remain. React on the incoming side; let cracks communicate lost strength, including on partial absorption. Break or fade the ward when protection actually ends. Give Moonveil’s reflected projectiles their own return cue so they cannot be mistaken for an Aegis block.
- [x] **Grimoire practice — give each cast a consequence.** Use the first three relevant spell pages for repeatable, safe practice: land a full draw, interrupt a lunge, or catch a blow. Keep existing gesture hints and remapping; practice must not spend combat resources or affect campaign state.

## Combat feel revision

- **Bow:** Move the aiming hand to place its marker on a target. The other hand draws and releases. The shot uses the aiming hand’s latest tracked palm position when the pinch release is confirmed.
- **Frostbind:** A bind arrests a normal creature's lunge, including a flyer in midair. There is a choice: keep the opening, or spend it with an 80%+ bow draw to shatter the ice for 24 bonus damage and knockback. Slowed bosses and eggs do not grant this bonus. A successful catch and an empty patch of frost have different impact sounds.
- **Aegis:** The palm plants a disc three metres down the aim line. Its opening shove makes room; a bolt or charging body crossing its face spends the ward's strength there. An overpowered ward lets the remainder through. A bolt outside the disc can miss it. The ringing contact and spreading fracture live on the disc, leaving the screen clear.

Use the existing gesture output, combat timers, feedback events and illustrated effects. Keep effects legible by shape with sound muted or reduced motion enabled. Avoid a separate timer for any visual that claims a gameplay state has ended.

### Hands-on revision

- Either hand can aim using the original palm cursor and its smoothing. The string creaks as you pull. Flight time distinguishes a full draw from a short loose even at close range.
- Hold Frostbind on an advancing creature: its stride and wind-up slow during the sign. Breaking aim lets it recover. Completing the sign freezes the selected creature immediately, before the ground ice finishes growing.
- Keep the casting palm open to carry Aegis into the path of a bolt. The visible disc and its collision surface move together and yield on contact. Lower the hand to park it. Steering a raised ward does not refresh its strength or lifetime.

### Performance pass

An isolated 640×360 Chromium/WebGL render before and after the change recorded 18 → 5 draw calls for an arrow model, 27 → 3 for the growing Frostbind at 0.5 s, and 9 → 1 for an unstruck Aegis at 1.5 s. These are effect-only draw calls, not combat frame rates. Arrow geometry is baked once, surrounding crystals use instancing, and the held ward draws its opening runes again only on contact. Hand markers follow display time through impact slow-motion.

## Deferred validation

**Blackthorn Wake:** Hold a closed fist to send the ridge down a lane. A thump underfoot and a brief upward camera jolt mark the first split; woody creaks travel with the ridge and fade into the distance. The hooks check bodies as they pass. A crossing spirit can dodge or step into them; a catch lifts it and makes a dry, spatial crack. One nearby catch can give a smaller follow-up jolt. Reduced Motion keeps the audio and suppresses the camera kick.

**Forest memory:** The initial split layers a resonant timber break over the ground impact, briefly ducking the forest bed. As the ridge passes, trail plants fold away, loose soil and stones hop, and nearby trees shed leaves. Cast Ember Lash on exposed roots to send fire along connected cuts. Frostbind cools a small section for five seconds, extinguishes it, and can keep the fire from reaching dry ground beyond. Torn soil, stubs, and charcoal are stored in world coordinates in the local campaign; ice, fire, smoke, and leaves are temporary. Trials are separate, and resetting the journey clears its scars.

**Wisp Swarm:** The horns sign calls four lights from the crowns. Their staggered dives track living creatures independently of the casting hand; each contact has its own spatial chime. If a quarry dies, its wisp can turn toward an unclaimed spirit within twelve metres of its last sighting. Without a quarry it returns to the canopy. Each spirit can be struck once per cast.

**Ember Lash:** Either hand can cast with a raised thumb and extended index; curl the other three fingers. Aim with the fingertip, hold briefly, then lower the thumb to rearm. A flame loop runs down the lash and snaps at the selected point. The ribbon recoils as a short flame and smoke rise from the contact. The scorch follows the moving skin and glows on real burn ticks; up to three cooled marks remain. Only a ground impact leaves a scorch on the ground.

**Stormstrike and Thornsnare:** Stormstrike keeps the downward flick. Near hits shake the view and combat HUD. The HUD trails along its movement, then snaps back into focus. Far hits leave a faint glint, and Reduced Motion disables the screen shock. Thornsnare keeps the downward palm press. Raised dirt and narrow fissures mark where the thorny branches emerge. They cross in front of and behind each creature, climb at a rate based on its size, then visibly squeeze it before releasing on its actual hold timer.

On-device checks:

- [ ] Compare a short and full draw at the same body point; check precision and egg hits separately.
- [ ] Move the aiming hand across the centre, settle the marker on a target, and release. Repeat with the hands swapped; check that a strong draw knocks an ordinary creature back.
- [ ] Catch a dive, then compare waiting for thaw to spending the freeze with a strong arrow. Shoot a bolt into the ward edge and one just outside it; compare a stopped charge to a hit that breaks the ward.
- [ ] Freeze a lunging creature, refresh the freeze, and slow a boss. Check that the release cue matches when each can move normally again.
- [ ] Absorb a hit, take one that exceeds the remaining shield, let an untouched ward expire, and compare a Moonveil reflection.
- [ ] Try the three practice outcomes and one short webcam encounter on low graphics with reduced motion. Can a player read draw strength, thaw, and ward strength without labels?
