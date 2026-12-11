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
        count = 165 if dead else 46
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
    # Image rows run downward; the texture upload flips them. Use opaque data
    # so decoding a low radius cannot premultiply away narrow dark cuts.
    channels = np.stack((ink, raised * .62 + grain * .38, radius / 4.), axis=2)
    return Image.fromarray(np.uint8(255 * np.clip(channels[::-1], 0, 1) + .5))


if __name__ == '__main__':
    for kind, spec in json.loads(PROFILES.read_text()).items():
        paint(kind, spec).save(SET / (kind + '-bark.webp'), lossless=True, method=5)
