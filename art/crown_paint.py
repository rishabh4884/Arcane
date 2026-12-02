"""Paint seamless sprays for the solid crown masses. RGB stores shade, wash and relief."""
import math
from pathlib import Path
import random

from PIL import Image, ImageDraw

SET = Path(__file__).resolve().parents[1] / 'public/art/sets/edge'
SIZE = 768


def deposit(draw, polygon, pigment):
    x, y = zip(*polygon)
    offsets_x = [0] + ([SIZE] if min(x) < 0 else []) + ([-SIZE] if max(x) > SIZE else [])
    offsets_y = [0] + ([SIZE] if min(y) < 0 else []) + ([-SIZE] if max(y) > SIZE else [])
    for dx in offsets_x:
        for dy in offsets_y:
            draw.polygon([(a+dx, b+dy) for a, b in polygon], fill=pigment)


def paint(birch):
    rng = random.Random(731 if birch else 119)
    image = Image.new('RGB', (SIZE, SIZE), (136, 48, 62))
    draw = ImageDraw.Draw(image)
    # Large groups contain small internal strokes. Painting from back to front
    # gives adjacent leaves a common boundary and leaves broad shadows between groups.
    clusters = [(rng.uniform(x, x+1)*SIZE/5, rng.uniform(y, y+1)*SIZE/5)
                for y in range(5) for x in range(5)]
    rng.shuffle(clusters)
    for x, y in clusters:
        bearing = .6 + .64 * math.sin(x*math.tau/SIZE) + rng.uniform(-.68, .68)
        axis = (math.cos(bearing), math.sin(bearing))
        side = (-axis[1], axis[0])
        reach = rng.uniform(98, 176)
        wash = rng.uniform(.26, .68)
        for j in range(rng.randint(6, 9)):
            t = j / 9
            hand = -1 if j%2 else 1
            curl = hand * math.sin(t*math.pi)*13
            origin = (x+reach*t*axis[0]+curl*side[0], y+reach*t*axis[1]+curl*side[1])
            angle = bearing+hand*rng.uniform(.47, 1.16)*(1-t*.34)
            dx, dy = math.cos(angle), math.sin(angle)
            length = rng.uniform(72, 112)*(1-.34*t)
            width = length*rng.uniform(.28,.38)
            skew = rng.uniform(-.35,.35)
            def point(u, v):
                offset=width*(v+skew*u*u)
                return (origin[0]+dx*u*length-dy*offset, origin[1]+dy*u*length+dx*offset)
            if birch:
                margin=[(.13,.65),(.29,.99),(.43,.80),(.52,.84),(.70,.54),(.83,.32)]
            else:
                margin=[(.15,.46),(.30,.77),(.38,.67),(.50,1),(.60,.86),(.72,.92),(.84,.68),(.92,.35)]
            left=[point(u,-v*.88) for u,v in margin]
            right=[point(u,v) for u,v in reversed(margin)]
            tip=point(1,0)
            tone = min(.95,wash+.22*t+rng.uniform(-.12,.10))
            # A recessed overlap, the rolled face, then an incomplete brush of
            # lighter pigment. Only selected leaves receive a narrow accent.
            deposit(draw, [point(0,0),*left,tip,*right], (int(110+65*(1-tone)),int(48+56*tone),int(88+32*tone)))
            deposit(draw, [point(.03,0),*[point(u,-v*.75) for u,v in margin],point(.96,0),point(.49,.13)],
                    (int(63-32*tone),int(70+108*tone),int(113+65*tone)))
            if j%3:
                deposit(draw,[point(.19,-.13),point(.39,-.37),point(.65,-.34),point(.84,-.08),point(.50,-.17)],
                        (int(44-24*tone),int(98+115*tone),int(141+39*tone)))
    path = SET / ('birch-crown.webp' if birch else 'oak-crown.webp')
    image.resize((512,512),Image.Resampling.LANCZOS).save(path,lossless=True,method=5)


if __name__ == '__main__':
    paint(False)
    paint(True)
