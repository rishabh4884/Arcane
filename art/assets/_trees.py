"""
Shared tree builder for the wood's species (not an asset itself: the leading underscore keeps it out
of `npm run art -- all`).

A tree is designed in three layers: a trunk with an irregular, twisting, squared section; buttress roots
that splay and sink; limbs and branches that reach before the crown; a crown composed from masses (a
body, shoulders, strays) whose edges break into leaf clusters. Bark has long plates and cracks that run
with the grain, moss on the shaded side, soil climbing the roots.
"""
from dataclasses import dataclass, field

import numpy as np

from arcane_art.paint import grain_noise, hue_shift_shadow, mix, noise, smoothstep, srgb_to_linear
from arcane_art.pipeline import AssetSpec, Painted, Part, Surface
from arcane_art.sdf import Attr, Ellipsoid, Relief, Sculpt, hexcol


@dataclass
class Bough:
    """Continue a leader past the elbow. Each fork departs at a fraction of its parent's length."""
    leader: tuple
    forks: tuple  # (station, joint radius, points after the joint)


@dataclass
class TreeDesign:
    name: str
    seed: int = 1
    height: float = 8.6
    base: float = 0.85                 # trunk half-width at the flare
    top: float = 0.24
    lean: tuple = (0.3, -0.15)         # top offset (x, z)
    bends: int = 2
    twist: float = 0.9
    square: float = 2.4
    roots: int = 7
    root_fan: tuple = ()  # (angle, height at flare, length, width, outward bend)
    limbs: list = field(default_factory=list)   # (height, angle, length, rise, radius)
    broken: tuple | None = None        # (height, angle) of a limb snapped off short
    crown: list = field(default_factory=list)   # (centre, radii)
    # The bole first, then the load-bearing limbs in opening order.
    boughs: tuple[Bough, ...] = ()
    crown_cell: float = 0.05
    hollow: tuple | None = None        # centre (x, y, z)
    bark: str = '#4a4136'
    bark_shade: str = '#2a241d'
    leaf: str = '#33432a'
    plates: Relief = field(default_factory=lambda: Relief(0.03, 2.6, 0.3, 'cracks', 4))
    paint: str = 'oak'                 # 'oak' | 'birch' | 'dead'
    trunk_cell: float = 0.014
    faces: int = 12000
    crown_faces: int = 5000
    lods: tuple = (3200, 900)


def build(d: TreeDesign) -> AssetSpec:
    rng = np.random.default_rng(d.seed)
    s = Sculpt('trunk')
    bark = Attr('bark', hexcol(d.bark), 'bark')
    tips = []

    def carry_forks(parent, design):
        # Root in the swept curve itself. Following arc length lets a fork stay
        # attached as the elbow moves and keeps its collar over sound wood.
        tips.append(parent.S[-1])
        for station, radius, points in design.forks:
            joint = [np.interp(station * parent.total, parent.cum, axis) for axis in parent.S.T]
            child = s.limb([joint, *points], radii=[
                (0, radius*1.10, radius*1.19), (.22, radius*.81, radius*.89),
                (.68, radius*.49, radius*.48), (1, .038, .039)],
                up=(0, 1, 0), attr=bark, k=radius*.86)
            tips.append(child.S[-1])

    # Trunk: a slow, irregular lean, squared and twisting as it climbs.
    pts = [np.array([0.0, -0.45, 0.0])]
    for i in range(1, d.bends + 3):
        t = i / (d.bends + 2)
        wob = (rng.random(2) - 0.5) * 0.35 * np.sin(t * np.pi)
        pts.append(np.array([d.lean[0] * t * t + wob[0], d.height * t, d.lean[1] * t * t + wob[1]]))
    end = d.top * (.66 if d.boughs else 1)
    s.limb(pts, radii=[(0, d.base * 1.08, d.base * 0.95), (0.08, d.base * 0.78, d.base * 0.7), (0.45, d.base * 0.58, d.base * 0.52),
                       (0.8, d.top * 1.35, d.top * 1.2), (1, end, end * 0.9)],
           square=[(0, d.square), (1, d.square - 0.2)], twist=[(0, 0), (1, d.twist)], up=(0, 0, 1), attr=bark, k=0.0, relief=d.plates)
    if d.boughs:
        # Begin the division low enough to read against the sky. The crown
        # hides only the slender tips, leaving the weight of the fork in view.
        assert len(d.boughs) == len(d.limbs) + 1
        design = d.boughs[0]
        back = pts[-1]*.46 + pts[-2]*.54
        leader = s.limb([back, pts[-1], *design.leader], radii=[
            (0, d.top*1.06, d.top*.96), (.32, d.top*.67, d.top*.63),
            (.64, d.top*.39, d.top*.36), (1, .044, .045)],
            up=(0, 0, 1), attr=bark, k=d.top*.35)
        carry_forks(leader, design)
    # Each buttress splits into a buried toe. Keep air between the high flutes.
    # Preserve the sequence for the upper limbs when revising a root fan.
    rng.random(5*d.roots)
    for i in range(d.roots):
        if d.paint in ('oak', 'birch'):
            # A bent knee, a long rolled tendon and a flattened tongue in
            # the soil. Carry the compression side of the knee farther up
            # the trunk. Preserve the random sequence for the upper branches.
            angle, h, length, width, bend = d.root_fan[i]
            axis = np.array([np.cos(angle), 0., np.sin(angle)])
            cross = np.array([-axis[2], 0., axis[0]])
            foot = d.base
            def mark(run, y, turn):
                return run * axis + [0, y, 0] + bend * turn * cross
            takeoff = foot*.97
            points = [mark(.32*foot, h, .08), mark(.61*foot, h*.67, -.13),
                      mark(.77*foot, h*.34, -.12), mark(takeoff,h*.141,.06),
                      mark(takeoff+(length-takeoff)*.34, width*.24, .58),
                      mark(takeoff+(length-takeoff)*.69, -.018,.97),
                      mark(length, -.15-.12*foot, .84)]
            keys = [(0,.32,.42),(.17,.64,.54),(.34,.79,.86),
                    (.50,1.12,.90),(.65,.82,.68),(.84,.51,.39),(1,.13,.12)]
            if d.paint == 'oak':
                # Old roots carry a raised knuckle over the washed bank.
                # Longer ones bow back out of the soil once before burying
                # their ends. Keep the last point and the underside planted.
                arch = width * (.46 if width > .31 else .31)
                points[2] += .07*axis - .14*bend*cross
                points[3] += .09*axis + [0, arch*.38, 0]
                points[4] += [0, arch, 0] + .13*bend*cross
                points[5] += [0, arch*.31, 0] - .20*bend*cross
                keys = [(0,.32,.42),(.17,.64,.54),(.34,.84,.93),
                        (.50,1.12,.96),(.65,.76,.81),(.84,.44,.48),(1,.13,.12)]
            s.limb(points, radii=[(t,width*ru,width*rv) for t,ru,rv in keys],
                   square=[(0,2.15),(.46,2.71),(.73,2.2),(1,1.9)], up=axis,
                   attr=bark,k=.226*foot,twist=[(0,0),(.57,bend*.65),(1,0)])
            if width>.31:
                # The lip divides under load, with its smaller child following
                # the bank to one side rather than radiating from the bole.
                hand=1 if bend<0 else -1
                branch=[points[2],points[3]+cross*(.41*width*hand),
                        points[4]+cross*(.94*width*hand)-[0,.034,0],
                        points[5]+cross*(1.69*width*hand)-[0,.13,0]]
                s.limb(branch,radii=[(0,.11,.14),(.35,.184,.18),(.67,.136,.121),(1,.051,.035)],
                       up=axis,attr=bark,k=.094)
                if d.paint == 'oak':
                    # A tendon rising from the shoulder runs off to one
                    # side of the knee. Both ends turn back into the wood.
                    tendon = [points[1],points[2]+axis*.23,
                              points[3]+[0,width*.72,0]+cross*(width*.28*hand),
                              points[4]+[0,width*.63,0]+cross*(width*.42*hand),points[5]]
                    s.limb(tendon,radii=[(0,.061,.087),(.32,.146,.164),(.57,.155,.142),
                                         (.78,.109,.090),(1,.048,.060)],
                           square=[(0,2),(.48,2.51),(1,2)],up=axis,attr=bark,k=.089)
            continue
        else:
            # Start each flute well inside the bole. The exposed ridge grows
            # down the trunk, rolls onto the bank and disappears under it
            # before the swept section closes. Retain the five draws above so
            # changing the foot never changes the tree's broken upper limbs.
            angle, h, length, breadth, bend = d.root_fan[i]
            axis = np.array([np.cos(angle), 0., np.sin(angle)])
            cross = np.array([-axis[2], 0., axis[0]])
            def at(run, rise, sweep):
                return axis * run + [0, rise, 0] + cross * (bend * sweep)
            points = [at(.18, h, -.06), at(.41, h*.65, -.17), at(.57, h*.31, .02),
                      at(.81, h*.111, .24), at(.82 + (length-.82)*.52, -.008, .78),
                      at(length, -.275, 1.)]
            keys = [(0, .40, .42), (.18, .58, .59), (.39, .97, 1.12),
                    (.57, 1., 1.03), (.76, .59, .64), (1, .17, .18)]
            s.limb(points, radii=[(t, breadth*ru, breadth*rv) for t,ru,rv in keys],
                   square=[(0,2.1),(.54,2.37),(1,1.84)], up=axis, attr=bark,
                   k=.18, relief=Relief(.009, 2.2, .36, 'cracks', 4))
            continue
    if d.paint == 'oak':
        # The old oak has an open tear. The leaning oak has knitted over,
        # with only a short slit in the crook. A high lip folds over the
        # wound on the compression side, then dies back into ordinary bark.
        angle = 3.32 if d.seed == 11 else .84
        out = np.array([np.cos(angle), 0, np.sin(angle)])
        across = np.array([-out[2], 0, out[0]])
        up = np.array([0., 1., 0.])
        centre = pts[1] + (pts[2]-pts[1])*.11 + out*d.base*.60
        def edge(x,y,z):
            return centre + across*x + up*y + out*z
        for path in [
                [edge(.13,-1.36,-.25),edge(-.13,-.57,-.012),edge(-.24,-.054,.041),
                 edge(-.14,.29,.064),edge(.032,.52,-.035),edge(.24,.92,-.23)],
                [edge(.12,-.81,-.17),edge(.096,-.34,.036),edge(.203,.036,.006),
                 edge(.167,.34,-.01),edge(.103,.65,-.17),edge(.05,.76,-.26)]]:
            s.limb(path,radii=[(0,.053,.036),(.31,.086,.088),(.62,.099,.075),(1,.024,.022)],
                   attr=bark,up=out,k=.109)
        if d.seed == 11:
            frame = np.column_stack([across*.971-up*.239, up*.971+across*.239, -out])
            s.sub(Ellipsoid(edge(-.028,.02,.073),(.177,.371,.282),frame), k=.048)
            s.sub(Ellipsoid(edge(.037,.22,.063),(.090,.206,.201),frame), k=.061)
        else:
            s.crease([edge(.04,-.48,.082),edge(-.051,-.17,.081),edge(.023,.13,.074),
                      edge(.121,.43,.016)],.077,.060)
    # Limbs reaching out, each with two branches; one may be snapped short.
    scaffolds = []
    for i, (y, a, ln, rise, r) in enumerate(d.limbs):
        dv = np.array([np.cos(a), 0, np.sin(a)])
        t = y / d.height
        base = np.array([d.lean[0] * t * t, y, d.lean[1] * t * t]) + dv * d.top
        p1 = base + dv * ln * 0.45 + np.array([0, rise * 0.55, 0])
        p2 = base + dv * ln + np.array([0, rise, 0]) + np.array([-dv[2], 0, dv[0]]) * ln * 0.12
        if d.boughs:
            # A bough bears down just beyond the crotch, then turns toward
            # the light. The far end splits across different banks of leaves.
            design = d.boughs[i + 1]
            heel = base + dv*ln*.21 + np.array([0,rise*.12,0])
            p1 += np.array([-dv[2],0,dv[0]])*ln*.10
            leader = s.limb([base, heel, p1, *design.leader], radii=[
                (0,r,r*.90), (.36,r*.74,r*.69), (.57,r*.49,r*.44),
                (.79,r*.28,r*.25), (1,.044,.042)],
                up=(0,1,0), attr=bark, k=r*.70, relief=d.plates)
            carry_forks(leader, design)
        else:
            scaffolds.append((base, p1, p2, r))
            taper = [(0,r,r*.90),(.5,r*.62,r*.58),(1,r*.22,r*.22)]
            s.limb([base,p1,p2], radii=taper, up=(0, 1, 0), attr=bark, k=r * 0.7, relief=d.plates)
        # The raised grain runs down from the compression side of the joint.
        collar = base - np.array([0, r * 2.2, 0]) - dv * r * .47
        shoulder = base + dv * r * 1.42 + np.array([0, r * .26, 0])
        s.limb([collar, shoulder, base + (p1 - base) * .78],
               radii=[(0, r * .57, r * .50), (.44, r * 1.12, r * 1.27), (1, r * .52, r * .55)],
               up=(0, 1, 0), attr=bark, k=r * .77)
        if d.boughs:
            continue
        for j in range(2):
            q0 = p1 + (p2 - p1) * (0.3 + j * 0.35)
            side = np.array([-dv[2], 0, dv[0]]) * (1 if j else -1)
            q1 = q0 + side * ln * 0.25 + dv * ln * 0.18 + np.array([0, ln * 0.22, 0])
            s.limb([q0, q1], radii=[(0, r * 0.36, r * 0.33), (1, r * 0.1, r * 0.1)], up=(0, 1, 0), attr=bark, k=r * 0.3)
    if d.broken:
        y, a = d.broken
        dv = np.array([np.cos(a), 0, np.sin(a)])
        t = y / d.height
        base = np.array([d.lean[0] * t * t, y, d.lean[1] * t * t]) + dv * d.top
        stub = base + dv * 0.7 + np.array([0, 0.25, 0])
        s.limb([base, stub], radii=[(0, d.top * 0.9, d.top * 0.8), (1, d.top * 0.6, d.top * 0.55)], up=(0, 1, 0), attr=bark, k=d.top * 0.5, relief=d.plates)
        s.carve_plane(stub - dv * 0.05, dv + np.array([0, 0.4, 0]), Ellipsoid(stub, (0.4, 0.4, 0.4)), k=0.01)
        s.displace(Relief(0.04, 9.0, 1.0, 'cracks', 41), bound=Ellipsoid(stub, (0.3, 0.3, 0.3)))
    # A crown must grow from a bough. Several old side masses hovered above the designed limbs;
    # grow load-bearing forks into their undersides, with collars that merge into the trunk.
    for ci, (centre, radii) in enumerate(d.crown):
        end = np.asarray(centre, float)
        lateral = np.linalg.norm(end[[0, 2]])
        if lateral < 0.75 or d.boughs:
            continue
        # Inherit an existing load-bearing limb. Starting every spray at the bole
        # made a second set of parallel struts in every view from underneath.
        base, elbow, tip, parent_radius = min(scaffolds, key=lambda limb: np.linalg.norm(
            (end-limb[2])*[1,.46,1]))
        across = np.array([-end[2],0,end[0]]) / lateral
        start = elbow + (tip-elbow)*(.24+.12*(ci%3))
        bend = start + (end-start)*[.62,.44,.62] + across*.16
        radius = min(parent_radius*.78, .10+lateral*.035)
        s.limb([start,bend,end], radii=[(0,radius,radius*1.14),(.55,radius*.71,radius*.78),(1,.03,.034)],
               up=(0,1,0), attr=bark, k=radius*.7)
        # A terminal Y supports the overhanging leaf sprays on either side.
        for side in [-1,1]:
            spray=end+across*side*radii[0]*.50+[0,-.27*radii[1],0]
            s.limb([bend,bend+(spray-bend)*[.60,.71,.60],spray],
                   radii=[(0,radius*.58,radius*.62),(1,.027,.03)],
                   up=(0,1,0),attr=bark,k=radius*.43)
    if d.hollow is not None:
        s.sub(Ellipsoid(d.hollow, (d.base * 0.24, d.base * 0.4, d.base * 0.3)), k=0.05)
    s.displace(Relief(0.006, 9.0, 0.3, 'ridged', 21))
    parts = [Part(s, cell=d.trunk_cell, faces=d.faces)]
    if d.crown:
        crown = Sculpt('crown')
        leaf = Attr('leaf', hexcol(d.leaf), 'leaf')
        for ci, (c, r) in enumerate(d.crown):
            c, r = np.array(c), np.array(r)
            # A raised inner crown, with fans of foliage borne on the reaching bough.
            # Vary the depth and stagger the fans; the sky shows between their lower tips.
            crown.ellipsoid(c + [0, .19*r[1], 0], r * [.71, .74, .69], leaf, k=min(r)*.18)
            direction = np.arctan2(c[2], c[0]) if ci else d.seed * .42
            # The oak crown is a sweep of three interlocking leaf banks. Its
            # hanging hem runs outward in the limb's direction. Vary the break
            # between banks per branch so the tree doesn't repeat a rosette.
            if d.paint == 'oak':
                fans = [(-1.08,.65,-.22,.69), (.14,.92,-.37,.62), (1.42,.54,.14,.55)]
                direction += .35*np.sin(ci*1.72)
            else:
                fans = [(-1.29,.59,-.18,.55),(-.57,.85,-.40,.46),(.09,.97,-.26,.52),
                        (.86,.74,.01,.52),(2.15,.54,.31,.52),(3.26,.65,.13,.46)]
            for j, (angle, reach, height, width) in enumerate(fans):
                a = direction + angle + .16*np.sin(ci*1.7 + j)
                axis = np.array([np.cos(a), 0, np.sin(a)])
                side = np.array([-axis[2], 0, axis[0]])
                tip = c + r*(axis*reach + [0,height,0])
                # Broad-leaved oak carries deep, irregular banks of foliage;
                # birch carries smaller pendant fans on the drooping branchlets.
                birch = d.paint == 'birch'
                fan = r * [width*(.69 if birch else 1), .41+.10*np.cos(ci+j), width*.84]
                if birch:
                    crown.ellipsoid(tip, fan, leaf, k=min(fan)*.41)
                    knuckle = c + (tip-c)*.58 + [0,.12*r[1],0]
                    crown.ellipsoid(knuckle,fan*[1.02,.89,.93],leaf,k=min(fan)*.39)
                else:
                    # Each bank has a long axis of its own, a full shoulder and
                    # a turned-under tip. The wide face reads on a lateral walk.
                    bank_frame = np.column_stack([axis, [0,1,0], side])
                    bank = [fan[0]*1.15,fan[1]*.94,fan[2]*.74]
                    crown.ellipsoid(tip, bank, leaf, k=min(bank)*.45, rot=bank_frame)
                    knuckle = c + (tip-c)*.51 + [0,.09*r[1],0]
                    crown.ellipsoid(knuckle,fan*[1.08,1.08,1.02],leaf,k=min(fan)*.53)
                small = tip + r*(axis*.23 + side*(.19 if j%2 else -.19)
                                     + [0,-.36 if birch else -.19,0])
                crown.ellipsoid(small, fan*[.54,.87 if birch else .71,.58], leaf, k=min(fan)*.20)
            # A fork of open sky cuts in from an edge, below the light-bearing crown.
            gap = direction + 1.63
            opening = c + r*[.78*np.cos(gap), -.59, .78*np.sin(gap)]
            crown.sub(Ellipsoid(opening, r*[.38,.28,.42]), k=min(r)*.09)
        # The edge breaks into clusters: deeper cells, then fine leafiness.
        crown.displace(Relief(.063 if d.paint == 'oak' else .12, 1.1, 1.0, 'cells', 7))
        crown.displace(Relief(.013 if d.paint == 'oak' else .04, 4.5, 1.0, 'cells', 13))
        if tips:
            # Leave room for the coarse surface export and for the wind to
            # move the leaves without exposing the cut plane of a branch.
            depth = crown.field(np.asarray(tips))
            if np.any(depth > -.18):
                raise ValueError(f'{d.name} has exposed tips at {np.asarray(tips)[depth > -.18]}')
        parts.append(Part(crown, cell=d.crown_cell, faces=d.crown_faces))
    shelter = crown if d.boughs and d.crown else None
    return AssetSpec(d.name, parts, lambda m: paint(m, d, shelter), texture=2048, bake_size=2048, height=d.height + 3, centre=d.height * 0.55,
                     extrusion=0.04, lods=d.lods, closeups=[('roots', 30, 0.8, 5.5, 50), ('bark', 10, 2.0, 2.2, 60)])


def shade_oak_joints(points, wood, crown, albedo):
    """Carry the cool underside of each bank of leaves down onto its wood."""
    # Leaf and bark are meshed separately. A wood-only occlusion bake leaves
    # bright-looking cut ends even when the forks reach well inside the leaves.
    near = wood & (points[:, 1] > 4.)
    if near.any():
        gap = crown.field(points[near])
        shade = 1. - smoothstep(.04, .86, gap)
        albedo[near] *= 1. - np.outer(shade, (.86, .76, .61))


def paint(m: Surface, d: TreeDesign, shelter: Sculpt | None = None) -> Painted:
    P, N = m.V, m.N
    col = srgb_to_linear(m.color)
    barkz = m.zone == 'bark'
    g = grain_noise(P, (0, 1, 0), 3.0, 0.25, d.seed)
    crev = np.clip(-m.curv * 0.6, 0, 1)
    crest = np.clip(m.curv * 0.5, 0, 1)
    if d.paint == 'birch':
        # Pale papery bark peeling in bands, dark lenticels and black diamonds where branches were.
        c = col * (0.9 + 0.2 * g[:, None])
        bands = smoothstep(0.62, 0.7, grain_noise(P, (1, 0, 0), 6.0, 0.15, d.seed + 3))
        c = mix(c, srgb_to_linear(np.array([0.12, 0.11, 0.1])), bands * smoothstep(0.4, 0.7, noise(P, 3.0, 2, d.seed)) * 0.85)
        c = hue_shift_shadow(c, crev * 0.8 + (1 - m.ao) * 0.5, toward=(0.1, 0.1, 0.1))
    elif d.paint == 'dead':
        c = col * (0.85 + 0.3 * g[:, None])
        c = hue_shift_shadow(c, crev * 0.8 + (1 - m.ao) * 0.6)
        c = mix(c, c * 1.8 + 0.04, crest * 0.6)
    else:
        # Follow the twist of the bole with two broad brush faces. Curvature is
        # only a small accent: baking every little hollow black makes a mottled
        # trunk long before any camera-dependent lighting reaches the geometry.
        t = np.clip(P[:,1]/d.height, 0, 1)
        fibre = np.arctan2(P[:,2]-d.lean[1]*t*t,P[:,0]-d.lean[0]*t*t) - d.twist*t
        raised_face = smoothstep(.08,.87,np.cos(2*fibre + .43*np.sin(P[:,1]*.74)))
        roll = raised_face * (.47 + .53*smoothstep(.14,.84,m.ao))
        c = col * (.94 + .13*g[:,None])
        c *= 1. + np.outer(roll,[.27,.20,.11])
        c = hue_shift_shadow(c, crev*.15+(1-m.ao)*.36, toward=(.12,.15,.18))
        c = mix(c, c*1.18, crest*.18)
    moss_amt = smoothstep(0.1, 0.7, -N[:, 2] * 0.6 + N[:, 1] * 0.7 + (noise(P, 1.3, 3, 5) - 0.5) * 0.9) * (1 - smoothstep(1.0, 4.0, P[:, 1]))
    if d.paint == 'birch':
        # Paper bark gives way to an irregular skirt of old, split bark.
        # The knee is stained by the bank, even in the lantern's warm pool.
        above = P[:,1] - np.hypot(P[:,0],P[:,2])*.32
        peel = smoothstep(.10,.86,above+.26*(g-.5)+.084*np.sin(P[:,0]*18+P[:,2]*9))
        shoe = srgb_to_linear(np.array([.284,.236,.20]))
        c = mix(shoe * (.67+.33*m.ao)[:,None], c, .043+.957*peel)
        moss_amt *= 0.4
    moss = srgb_to_linear(np.array([0.22, 0.29, 0.12])) * (0.75 + 0.5 * noise(P, 9, 2, 6))[:, None]
    if d.paint == 'oak':
        # A single moss seam occupies the upward-facing damp bank of the root.
        # Its umber undertone keeps bark and moss related in the deep shade.
        moss = srgb_to_linear(np.array([.238,.248,.155]))
        seam = smoothstep(.42,.78,N[:,1]*.84 - N[:,2]*.36)
        moss_amt *= seam * (1.-smoothstep(.50,2.15,P[:,1]))
    c = mix(c, moss, np.clip(moss_amt, 0, 1) * 0.9)
    lichen = smoothstep(0.7, 0.78, noise(P, 7, 2, 8)) * (1 - moss_amt)
    c = mix(c, srgb_to_linear(np.array([0.5, 0.54, 0.42])), lichen * (.10 if d.paint == 'oak' else .55))
    soil = 1 - smoothstep(-0.1, 0.35, P[:, 1])
    c = mix(c, srgb_to_linear(np.array([0.1, 0.08, 0.06])), soil * 0.85)
    if d.hollow is not None:
        hol = np.linalg.norm((P - np.array(d.hollow)) / (np.array([0.24, 0.4, 0.3]) * d.base * 1.25), axis=1) < 1.05
        c = np.where((hol & (m.ao < 0.8))[:, None], srgb_to_linear(np.array([0.04, 0.03, 0.025])), c)
    if d.paint == 'oak':
        # Each painted return follows its own knee from the standing
        # flute down to the windward side of the rolled wood. A short
        # crease separates it from the adjoining fold in the root fan.
        for angle, h, length, width, bend in d.root_fan:
            axis = np.array([np.cos(angle),0.,np.sin(angle)])
            run = P @ axis
            travel = smoothstep(.76, length*.73, run)
            across = P @ np.array([-axis[2],0.,axis[0]]) - bend*(travel-.1)
            across *= 1 if bend < 0 else -1
            turn = across/width - .33*travel + .11*np.sin(4*run+2*P[:,1])
            exposed = smoothstep(.43,.93,run) * (1.-smoothstep(.56*h,h,P[:,1]))
            exposed *= smoothstep(.018,.28,P[:,1]) * smoothstep(-.14,.56,N[:,1]+.15)
            plate = exposed * (1.-smoothstep(.23,.72,abs(turn)))
            stroke = exposed * (1.-smoothstep(.04,.32,abs(turn-.75)))
            c *= 1.-.46*stroke[:,None]
            c += np.outer(plate,[.054,.032,.017])
        # A cool recess is local to the stem. Keep the raised edge warm.
        a = 3.32 if d.seed == 11 else .84
        near = np.cos(np.arctan2(P[:,2],P[:,0])-a)
        face = smoothstep(.86,.95,near)*(1-smoothstep(.38,.79,abs(P[:,1]-d.height*1.11/(d.bends+2))))
        pocket = face * (1-smoothstep(.38,.74,m.ao))
        c *= 1.-pocket[:,None]*.83
        c *= 1.+np.outer(face*smoothstep(.76,.99,m.ao),[.28,.19,.11])
    # A growth ring turns up around the *actual* branch collar. The narrow
    # recess and its broader rolled lip share a contour and taper into the bole.
    for y, a, length, rise, radius in d.limbs:
        t = y/d.height
        dx = P[:,0]-d.lean[0]*t*t
        dz = P[:,2]-d.lean[1]*t*t
        out = dx*np.cos(a)+dz*np.sin(a)
        side = dz*np.cos(a)-dx*np.sin(a)
        bend = (P[:,1]-y-(out-d.top)*rise/length)/(radius*1.45)
        arch = np.sqrt((side/(radius*1.36))**2 + bend**2)
        band = smoothstep(d.top*.30,d.top*.83,out)*(1-smoothstep(d.base*.79,d.base*1.48,out))
        trough = np.exp(-((arch-1.25)/.20)**2)*band
        bank = np.exp(-((arch-1.02)/.24)**2)*band
        c *= (1-.41*trough+.26*bank)[:,None]
    # Form shadow remains attached when the view swings round the tree.
    c *= (.53 + .47*m.ao[:,None])
    col = np.where(barkz[:, None], c, col)
    leafz = m.zone == 'leaf'
    lc = col * (.85 + .30 * noise(P, .94, 2, 11)[:, None])
    turning = smoothstep(-.55,.76,N[:,1])
    lc *= (.79+.29*turning)[:,None]
    lc += np.outer((1-turning)*m.ao,[.0018,.0028,.006])
    lc = mix(lc, lc * np.array([1.3, 1.35, 0.9]), np.clip(m.curv * 0.3, 0, 1) * 0.6)
    lc = hue_shift_shadow(lc, (1 - m.ao) * 0.85, toward=(0.05, 0.1, 0.11))
    col = np.where(leafz[:, None], lc, col)
    fx = np.zeros((len(P), 3))
    fx[leafz] = (0.15, 0.5, 0.25)
    fx[barkz, 0] = moss_amt[barkz] * 0.4
    albedo = np.clip(col, 0, 1)
    if shelter is not None:
        shade_oak_joints(P, barkz, shelter, albedo)
    return Painted(albedo=albedo, fx=fx)
