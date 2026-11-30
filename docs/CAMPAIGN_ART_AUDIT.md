# Hushwood campaign art audit

Baseline reviewed on 30 November 2026 at 5183285. The primary reference is the mature, painted woodland episode in the art bible. The clean color masses on the cast are part of that reference.

## Coverage

The local WebGL review advanced all 27 scene timelines chronologically at 24 simulation steps per second, rendered four representative frames per timeline, repeated eight farewells at their actual encounter marks and sampled 21 close-up acting and prop beats. It visited the 48 trail anchors and compared their camera positions in reverse. Forward and reverse matched. The creature trial pass advanced every one of the 16 designs through its first listed attack and captured five poses. The egg is a passive prop. The two secret sequences were sampled at 12 times altogether. All five distinct sound cues produced a Web Audio signal. These samples establish pose and placement evidence. Hardware tracking latency, speaker mix, subjective playback smoothness and GPU frame time on players' devices require separate measurement.

| Sequence or place | Observation and consequence |
| --- | --- |
| Intro, Tuck, flowers, name, Kindler | The hands and warm flower give the player a recognizable body. An open foreground and a centered glow recur across otherwise different dramatic beats. The brightest Kindler close-up fills most of the frame. Preserve the bright-light warning and reduced-motion controls. |
| Gorrik's empty bowls and farewell | The bowls make his motive readable. At 5.3 seconds a foreground boulder competes with his knees in the live encounter. |
| Matron, Matron's fall | Her wings read cleanly from above the cauldron. At 16.2 seconds in the mapped farewell a foreground trunk crosses the view toward the departing lights. |
| Grael, his memory, old fall and active gift | The scripted clearing shows the outstretched player palm. On the trail at 1.8, 7.5 and 13.1 seconds the tree beside the lens dominates the blossom, roots and hand. The spawn mark and script are identical throughout this comparison. |
| Widow, brood memory, old fall and active gift | The eggs and transfer are present. The Widow holds an arched, symmetrical stance through much of the death scene. Her rear abdomen and front legs need different support and timing. Her eggs read as striped stones when small. |
| Fenwyrm and Hollow Stag farewells | The serpent uses the water spell mesh and gets pulled back. Its corpse nearly disappears into the terrain. The Stag's antler silhouette and its rise from the body are legible. Keep the horse-sized body and spirit on the same mark during the rise. |
| Herald's memory and last toll | The skyward shot contains stars and moonlight. In the prone sequence the head lifts, the left hand braces and the right catches the cord. The 24/60 fps contact test is a valuable regression check. |
| Warden, keepers' memory, gathering, light-hunger, king, ending | The raised light and chest transfer read in close-up. In the live ending the trunk intersects the King's shot around 5 seconds and the slope conceals parts of the restoration around 21 seconds. The massed flower field samples the original clearing's height even when staged on a different hillside. |
| Trail 1–10, 11–22, 23–33, 34–48 | Geography is repeatable both ways. Across different soils the tread repeats the same soft sine-wave mark. Loom mushrooms look like flat pale disks. Huts and webs can be seen between nearby arms of the path. An object seen through a gap is consistent with the map, so keep the distant landmarks as bearings. |
| Goblin, root, hollow, wraith, mossling, thornback, moth | Mass and attack scale differ. The hovering moth starts clipped by the upper frame in its trial. Thornback fills the frame on contact, as expected for a charge. |
| Gorrik, Fenwyrm, Stag, Herald, Matron, Grael, Widow, egg and King | Gorrik's club and Grael's overhead reach silhouette clearly. The stationary trial framing favors upright bodies over flying creatures. The front view foreshortens the serpent. Attacks must stay aimable at their existing gameplay range. |
| Meteor and fissure | Purple vapor and the howl arrive on their own beats. Invoking both in the same part of the trail can put the fissure and the emerging heads inside the previous meteor. Both effects must leave room for the other's aftermath. |
| Forest air and light | Fog occupies fixed upright sheets across the negative-Z side of the map. The two clearing shafts turn broadside to the original arrival point. Looking across the route flattens those cues. |

## Why the last passes missed these shots

The camera solver tests the fallen actor's center at camera keys. It ignores the scripted gaze, the travel between keys and the geometry of a tree's roots. Navigation cylinders describe clearance for movement. They do a poor job of describing what the lens sees. Animation has a similar mismatch. The generic death pose bends a biped's spine and knees after the creature-specific acting has run. When the body has eight legs or a chain for a spine, those corrections can undermine a deliberate pose. The original forest and the first shader budgets assumed one casting view. Shot previews in that clearing, tests of event timing and a successful build all miss failures which depend on the actual slope, facing direction and preceding encounter.

## Implementation order and acceptance

1. Select a farewell orientation using the authored gaze and intervening camera positions. Include nearby rendered trunks, rocks and solid landmark geometry, terrain and enough lateral margin to see a subject's silhouette. Bound the search to scene entry. Preserve the fallen mark and the camera-attached hand. Plant the ending field on the local stage height. Compare the same eight deaths, especially Grael's palm and the King's first kneel and return of the flowers.
2. Fit flying actors within the trial view without changing campaign combat range, health or targeting. Give the Widow a weighted folded posture and the Fenwyrm a grounded lateral rest. Check them from close up and in the live death shots, then rerun Herald contact and encounter regressions.
3. Paint distinct stationary marks into the trail, with more broken edges and changes of soil along the walk. Give the fungus a stem, domed cap, folded underside and a quiet palette. Check near, grazing-angle and reverse views. Retain the fissure opening through the tread.
4. Give fog banks thickness in all viewing directions, distribute them across the journey and orient volumetric shafts to the moon. Preserve occlusion, fight visibility and reduced motion. Inspect the route in both directions and the flat horizon in the Herald shot. Keep atmospheric costs bounded.
5. Separate the meteor landing from an existing fissure and the fissure from an existing meteor. Check both activation orders, event cues, damage immunity and continued traversal.
6. Run the complete test suite and production build. Repeat the campaign, close-up and mechanical checks after integration. Record the limits of verification and the actual shipping commits.

