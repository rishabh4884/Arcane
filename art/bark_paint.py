"""Paint the lower wood around the shipped tree sculpts. Run after rebuilding the edge set.

Unroll horizontal sections of the actual bole, following its lean. Plates follow
the valleys between buttresses and divide around branch collars. Keep pigment,
relief and the depth at which they were painted separate for the game light.
"""
import json
from pathlib import Path
import struct

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d

SET = Path(__file__).resolve().parents[1] / 'public/art/sets/edge'
WIDTH, HEIGHT = 512, 768
PROFILES = Path(__file__).resolve().parent / 'sets/bark_profiles.json'


def read_mesh(path, name):
    data = path.read_bytes()
    length = struct.unpack_from('<I', data, 12)[0]
    gltf = json.loads(data[20:20 + length])
    node = next(n for n in gltf['nodes'] if n['name'] == name)
    primitive = gltf['meshes'][node['mesh']]['primitives'][0]

    def attribute(index):
        a = gltf['accessors'][index]
        view = gltf['bufferViews'][a['bufferView']]
        offset = 28 + length + view.get('byteOffset', 0) + a.get('byteOffset', 0)
        dtype = np.dtype({5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[a['componentType']])
        size = {'VEC3': 3, 'VEC4': 4, 'SCALAR': 1}[a['type']]
        return np.ndarray((a['count'], size), dtype, data, offset,
                          (view.get('byteStride', size * dtype.itemsize), dtype.itemsize))

    points = attribute(primitive['attributes']['POSITION'])
    wood = attribute(primitive['attributes']['COLOR_0'])[:, 3] == 0
    faces = attribute(primitive['indices']).reshape(-1, 3)
    return points[faces[wood[faces].all(axis=1)]]


def sections(faces, lean, heights, full_height):
    """First wood crossed going out from the core. Separate boughs keep their own pigment."""
    radius = np.zeros((HEIGHT, WIDTH))
    directions = 2 * np.pi * ((np.arange(WIDTH) + .5) / WIDTH - .5)
    dx, dz = np.cos(directions), np.sin(directions)
    low, high = faces[:, :, 1].min(axis=1), faces[:, :, 1].max(axis=1)
    for row, y in enumerate(heights):
        tri = faces[(low <= y) & (high > y)]
        end = np.roll(tri, -1, axis=1)
        crosses = (tri[:, :, 1] > y) != (end[:, :, 1] > y)
        start, end = tri[crosses], end[crosses]
        t = (y - start[:, 1]) / (end[:, 1] - start[:, 1])
        pairs = (start + (end - start) * t[:, None])[:, [0, 2]].reshape(-1, 2, 2)
        if not len(pairs):
            continue
        a = pairs[:, 0] - lean * (y / full_height)**2
        ex, ez = (pairs[:, 1] - pairs[:, 0]).T[:, :, None]
        ax, az = a.T[:, :, None]
        det = dx * ez - dz * ex
        with np.errstate(divide='ignore', invalid='ignore'):
            depth = (ax * ez - az * ex) / det
            along = (ax * dz - az * dx) / det
        hits = np.where((depth > .015) & (along >= 0) & (along <= 1), depth, np.inf)
        nearest = hits.min(axis=0)
        radius[row] = np.where(np.isfinite(nearest), nearest, 0)
    return radius


def paint_oak_roots(seed, angle, h, radius, ink, raised, grain):
    """Run the bark over a bent root. Angles follow the crest measured
    at four sections from the toe back into the vertical fluting."""
    # Leave narrow feet and the sheltered face of each big root quiet.
    # The last two fields give the side of the peeled edge and its width.
    curves = (
        [(-3.03, -3.05, -2.78, -2.72, 1, .123),
         (-.92, -.93, -1.28, -1.15, -1, .078),
         (.50, .52, .29, .23, -1, .136),
         (2.42, 2.44, 2.22, 2.25, 1, .097)] if seed == 11 else
        [(-2.45, -2.45, -2.59, -2.63, -1, .111),
         (.27, .29, .20, -.05, 1, .154),
         (1.34, 1.32, 1.56, 1.64, 1, .094)]
    )
    stop = np.searchsorted(h[:, 0], 1.41)
    h, radius, ink, raised, grain = (layer[:stop] for layer in (h, radius, ink, raised, grain))
    def ease(x):
        q = np.clip(x, 0., 1.)
        return q*q*(3.-2.*q)
    for i, (toe, heel, turn, neck, hand, width) in enumerate(curves):
        end = (.81, .98, 1.37, 1.12)[i]
        centre = np.interp(h, [.10, .39, .75, 1.12], [toe, heel, turn, neck])
        centre = gaussian_filter1d(centre, 7, axis=0, mode='nearest')
        across = hand * ((angle-centre+np.pi) % (2*np.pi)-np.pi) * radius
        # Lift the brush over the elbow, then split its point. Vary
        # pressure on the way down so no two ends line up on the soil.
        t = np.clip((h-.026)/end, 0., 1.)
        pull = np.sin(np.pi*t)**.64
        q = across/width - .34*np.sin(t*6.7+i) - .32*t
        q += .10*np.sin(16*t+2*i) + .05*np.sin(27*t)
        brush = pull*ease((q+1.18*pull)*1.43)*ease((.72*pull-q)*7.)
        chip = ease((t-.24)*11)*ease((.73-t)*5)
        stroke = q-.72*pull-.06
        nick = chip*np.exp(-((stroke-.23*chip)/.125)**2)
        split = ease((t-.18-.03*i)*17)*ease((.56+.03*i-t)*11)
        tongue = split*ease((stroke-.48)*5)*ease((1.32-1.4*t-stroke)*5)
        nick *= .24+.76*ease(abs(t-.42-.03*i)*12)
        fringe = chip*ease((q+.13)*8)*ease((.43-q)*8)
        # Soften the first broad wash where the wood overlaps itself.
        # Keep light, cut and surrounding middle separate even on a summit.
        shadow = pull*ease((stroke+.12)*6.)*ease((1.28-stroke)*1.3)
        ink[:] = np.maximum(ink*(1.-.54*brush), .53*nick+.16*shadow)
        raised[:] = np.maximum(raised*(1.-.58*shadow), .76*brush+.19*fringe+.62*tongue)
        grain[:] = np.maximum(grain*(1.-.61*shadow), .87*brush+.10*fringe+.51*tongue)


def paint(name, design):
    lx, lz = design['lean']
    height, seed = design['height'], design['seed']
    rng = np.random.default_rng(seed)
    y = (np.arange(HEIGHT) + .5) * height / HEIGHT
    radius = sections(read_mesh(SET / 'proxies.glb', name), np.array([lx, lz]), y, height)
    mode = ('nearest', 'wrap')
    surface = gaussian_filter(np.log(.12 + radius), (8, 4), mode=mode)
    valley = np.clip(gaussian_filter(surface, (13, 17), mode=mode) - surface, -.35, .35)
    x = (np.arange(WIDTH) + .5) / WIDTH
    ink = np.zeros_like(radius)
    raised = ink.copy()
    grain = ink.copy()
    birch = name.startswith('birch')
    dead = name.startswith('snag')

    if birch:
        # Folded margins on the silver skin. Keep broad areas of paper between
        # groups of lenticels. Split a few margins into an overlapping lower flap.
        for _ in range(145):
            u, h = rng.random(), rng.uniform(0, height)
            length = rng.uniform(.021, .12)
            delta = (x - u + .5) % 1 - .5
            end = np.maximum(0, 1 - (delta / length)**2)
            dy = y[:, None] - h - delta * rng.uniform(-.49, .49) - .028 * end
            width = rng.uniform(.009, .028)
            ink = np.maximum(ink, end * np.exp(-(dy / width)**2) * rng.uniform(.42, .86))
            raised = np.maximum(raised, end * np.exp(-((dy - width * 1.45) / (width * 1.6))**2) * .68)
            if length > .088:
                grain = np.maximum(grain, end * np.exp(-((dy + width * 2.3) / (width * 4.1))**2))
    else:
        # Individual plates with pointed, sometimes split ends. Start in a
        # local hollow. Follow its path while allowing the fibres to run out
        # and form a new plate farther up.
        # An old oak has a handful of broad growth plates sweeping out of
        # the compression side of a fork. Leave the other face of the bole
        # almost unmarked. A dead snag keeps its splintered, finer grain.
        if not dead:
            wide = gaussian_filter(surface, (23, 29), mode=mode)
            fold = np.clip(surface - wide, -.25, .25)
            ink = np.clip((-fold-.020)*1.9, 0, .42)
            raised = np.clip((fold-.035)*2.7, 0, .54)
        count = 165 if dead else 32
        for _ in range(count):
            bottom = rng.uniform(-1.65, height)
            short = rng.random() < .56
            length = rng.uniform(.24, .94) if short else rng.uniform(1.05, 2.85)
            if dead:
                length *= 1.26
            sample = int(np.clip((bottom + length * .45) / height * HEIGHT, 0, HEIGHT - 1))
            u = rng.random()
            window = (np.floor(u * WIDTH).astype(int) + np.arange(-14, 15)) % WIDTH
            anchor = window[np.argmax(valley[sample, window] - np.abs(np.arange(-14, 15)) * .0017)]
            if not short:
                u = (anchor + .5) / WIDTH
            t = (y - bottom) / length
            rows = np.flatnonzero((t > 0) & (t < 1))
            if not rows.size:
                continue
            sway = rng.uniform(-.042, .042)
            phase = rng.uniform(0, 2 * np.pi)
            spine = u + sway * (t[rows] - .45) + .008 * np.sin(t[rows] * 4.1 + phase)
            offsets = np.arange(-11, 12)
            cells = (np.floor(spine[:, None] * WIDTH).astype(int) + offsets) % WIDTH
            scores = valley[rows[:, None], cells] - abs(offsets) * .0025
            spine += gaussian_filter1d(offsets[scores.argmax(axis=1)].astype(float), 8) / WIDTH * (.28 if short else 1.)
            delta = (x - spine[:, None] + .5) % 1 - .5
            taper = np.sin(np.pi * t[rows, None])**.68
            width = rng.uniform(.0025, .0072) if dead else rng.uniform(.004,.009)
            width *= .14 + .86*taper
            # Widen and close the plate around a local sliver of exposed wood.
            split = np.maximum(0, np.sin(np.pi * (t[rows, None] - .10) / .65))
            branch = delta - width * (2.7 + 1.4 * np.sin(phase)) * split**1.8
            cut = np.exp(-abs(delta / width)**2.8)
            if rng.random() < .26:
                cut = np.maximum(cut, .69 * split * np.exp(-(branch / (width * .68))**2))
            ink[rows] = np.maximum(ink[rows], cut * taper * rng.uniform(.52, .98))
            raised[rows] = np.maximum(raised[rows], taper * np.exp(-((delta - 1.65 * width) / (1.38 * width))**2))
            grain[rows] = np.maximum(grain[rows], taper * np.exp(-abs((delta - width * 3.1) / (width * 3.8))**3.4))
    if not dead:
        # A few broad, sloping pieces of the skin run down into the root fan.
        # Trace the convex shoulders from the model section instead of using
        # repeated stripes. A gully is darkest on the side under the roll.
        angle = (x-.5) * (2*np.pi)
        h = y[:,None]
        s = gaussian_filter(surface,(4,3),mode=mode)
        slope = gaussian_filter1d(s,7,axis=1,order=1,mode='wrap')
        fade = lambda u: np.clip(u,0,1)**2 * (3-2*np.clip(u,0,1))
        low = fade((2.94-h)/2.15) if not birch else fade((1.41-h)/1.13)
        lip = s-gaussian_filter(s,(8,16),mode=mode)
        trough = fade((-lip-.009)*9)*low
        turn = fade((lip-.011)*8) * fade((slope+.010)*66) * low
        ink = np.maximum(ink,.74*trough)
        raised = np.maximum(raised,.84*turn)
        # Soft edge along the length, a short chisel edge across the grain.
        # The plates fan apart near the soil and come together under a fork.
        if not birch:
            shoulder = 3.32 if seed==11 else .84
            mid = height*1.11/(4 if seed==11 else 5)
            slit = np.arctan2(np.sin(angle-shoulder),np.cos(angle-shoulder))
            lift = (h-mid)/.67
            circ = .12*lift - .12 + .065*np.sin(4*lift)
            swelling = .29*np.exp(-lift**2*2.2)
            for u, bottom, length, width, sweep in [
                    (-.37,-.25,3.46,.134,.22),(.36,.02,3.07,.11,-.23),
                    (.67,.61,2.56,.075,-.095),(-.81,.11,1.85,.095,.32),
                    (1.18,.42,3.69,.17,-.27),(-1.45,-.4,2.25,.15,.42),
                    (2.78,.14,2.82,.15,.3),(2.22,.55,2.46,.075,.32),
                    (-2.31,-.25,4.6,.12,-.48),(-2.,1.41,2.21,.082,-.18)]:
                t=fade((h-bottom)/length)
                factor = np.sin(t*np.pi)**.68
                path = (u + sweep*(t-.42) + .052*np.sin(7*t+u)
                        + np.sign(u)*swelling*np.exp(-abs(u)*2.6))
                # Bend the two inner ridges outward around the scar.
                delta = np.arctan2(np.sin(slit-path),np.cos(slit-path))
                q = delta/(width*(.03+.97*factor))
                mark = factor * fade((q+1.8)*.47) * fade((.79-q)*3.9)
                edge = factor * np.exp(-((q-1.08)/.26)**2)
                grain = np.maximum(grain,.96*mark)
                raised = np.maximum(raised,.60*mark)
                ink = np.maximum(ink,.66*edge)
            stop=fade((.94-lift)*3.)*fade((lift+1.25)*2.37)
            if seed == 11:
                # The open cavity is darkest under the high side of the rim.
                # Let a slim return of light fall away on the far shoulder.
                bowl=np.hypot((slit-circ)*2.23,lift*.94)
                rim=stop*fade(.61+.83*lift-1.6*(slit-circ))
                ink=np.maximum(ink,.60*rim*np.exp(-((bowl-.61)/.108)**2))
                raised=np.maximum(raised,.90*rim*np.exp(-((bowl-.81)/.136)**2))
            else:
                # A healed slit, not another hollow. The taper opens into
                # two overlapping folds where the branch once broke off.
                seam = slit + .025 - .12*lift - .04*np.sin(5*lift)
                end = fade(.87-lift*lift)
                ink=np.maximum(ink,.56*end*np.exp(-(seam/.046)**2))
                flap = seam + .074 + .13*fade(.6-lift)
                raised=np.maximum(raised,.75*stop*fade(1.+lift)*np.exp(-(flap/.087)**2))
            paint_oak_roots(seed, angle, h, radius, ink, raised, grain)
        else:
            # Layered curls of silver skin at the top of the rough shoe.
            rag=.48+.12*np.sin(angle*2+.2)+.08*np.sin(angle*5)
            peel=np.exp(-((h-rag)/.12)**2)
            ink=np.maximum(ink,.52*peel*fade(.35+np.cos(7*angle)))
            raised=np.maximum(raised,.88*np.exp(-((h-rag-.062)/.052)**2))
    # Image rows run downward; the texture upload flips them. Use opaque data
    # so decoding a low radius cannot premultiply away narrow dark cuts.
    channels = np.stack((ink, raised * .62 + grain * .38, radius / 4.), axis=2)
    return Image.fromarray(np.uint8(255 * np.clip(channels[::-1], 0, 1) + .5))


if __name__ == '__main__':
    for kind, spec in json.loads(PROFILES.read_text()).items():
        paint(kind, spec).save(SET / (kind + '-bark.webp'), lossless=True, method=5)
