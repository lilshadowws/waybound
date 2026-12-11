"""Draws the Waybound app icon as 32x32 pixel art and exports all sizes.

Run from the repo root: python3 icons/src/make_icon.py  (needs Pillow)
"""
from PIL import Image
import random

N = 32
random.seed(7)
C = {
    'land': (222, 236, 212), 'land2': (212, 229, 201), 'park': (150, 206, 120), 'park2': (128, 188, 100),
    'bld': (232, 221, 202), 'bld2': (214, 201, 180),
    'river': (98, 176, 236), 'river2': (150, 210, 248),
    'road': (250, 250, 248), 'edge': (200, 192, 180),
    'blue': (47, 111, 232), 'blue2': (28, 78, 190), 'orange': (245, 158, 11), 'orange2': (200, 120, 6),
    'pole': (92, 58, 26), 'pole2': (60, 36, 14), 'red': (228, 52, 40), 'red2': (176, 30, 22), 'red3': (255, 112, 96),
    'shadow': (120, 130, 110), 'out': (40, 24, 16),
}
g = [[None] * N for _ in range(N)]

def put(x, y, c):
    if 0 <= x < N and 0 <= y < N:
        g[y][x] = c

def rect(x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(x, y, c)

# land with a subtle checker of map tiles
for y in range(N):
    for x in range(N):
        g[y][x] = 'land2' if (x // 4 + y // 4) % 2 and random.random() < 0.5 else 'land'

# parks and buildings
rect(0, 2, 7, 9, 'park'); rect(1, 3, 5, 7, 'park2'); rect(6, 9, 7, 11, 'park')
rect(26, 21, 31, 31, 'park'); rect(28, 24, 31, 29, 'park2')
rect(13, 2, 17, 6, 'bld'); rect(13, 6, 17, 6, 'bld2')
rect(13, 19, 19, 23, 'bld'); rect(13, 23, 19, 23, 'bld2')
rect(26, 10, 30, 14, 'bld'); rect(26, 14, 30, 14, 'bld2')

# river, stepping diagonally across the lower left
for i, (x, y) in enumerate([(0, 24), (2, 24), (4, 25), (6, 25), (8, 26), (10, 26), (12, 26), (14, 27), (16, 28), (18, 29), (20, 30), (21, 31)]):
    rect(x, y - 1, x + 2, y + 1, 'river')
    put(x + 1, y, 'river2'); put(x + 2, y, 'river2')

# streets: one across, two down
for x in range(N):
    put(x, 15, 'edge'); put(x, 16, 'road'); put(x, 17, 'road'); put(x, 18, 'edge')
for y in range(N):
    for x0 in (9, 23):
        put(x0, y, 'edge'); put(x0 + 1, y, 'road'); put(x0 + 2, y, 'road'); put(x0 + 3, y, 'edge')
for x in range(N):  # repaint crossings
    for y in (16, 17):
        put(x, y, 'road')

# two routes (two friends' ways) meeting at the flag
blue = [(10, y) for y in range(31, 16, -1)] + [(x, 16) for x in range(10, 19)]
orange = [(25, y) for y in range(31, 16, -1)] + [(x, 17) for x in range(25, 18, -1)]
for x, y in blue:
    put(x, y, 'blue'); put(x + 1, y, 'blue') if y > 16 else put(x, y + 1, 'blue2')
for x, y in orange:
    put(x, y, 'orange'); put(x - 1, y, 'orange') if y > 17 else put(x, y - 1, 'orange2')

# flag, off centre (upper right of the middle), pole planted where the routes meet
pole_x = 18
for y in range(6, 17):
    put(pole_x, y, 'pole'); put(pole_x + 1, y, 'pole2')
put(pole_x, 5, 'red3'); put(pole_x + 1, 5, 'red3')  # finial
cloth = {
    7:  range(20, 25),
    8:  range(20, 26),
    9:  range(20, 26),
    10: range(20, 25),
    11: range(20, 24),
}
for y, xs in cloth.items():
    for x in xs:
        put(x, y, 'red')
for x in range(20, 24):
    put(x, 7, 'red3')                      # highlight on top
for x in range(20, 24):
    put(x, 11, 'red2')                     # shade underneath
put(25, 9, 'red2'); put(24, 10, 'red2')    # wavy tip
# outline the flag and pole
flagcells = {(x, y) for y, xs in cloth.items() for x in xs} | {(pole_x, y) for y in range(5, 17)} | {(pole_x + 1, y) for y in range(5, 17)}
for (x, y) in list(flagcells):
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        if (x + dx, y + dy) not in flagcells and y + dy < 17:
            put(x + dx, y + dy, 'out')
# little shadow at the foot
put(pole_x - 1, 17, 'shadow'); put(pole_x + 2, 17, 'shadow')

img = Image.new('RGB', (N, N))
for y in range(N):
    for x in range(N):
        img.putpixel((x, y), C[g[y][x]])

out = 'icons/'
for size, name in [(1024, 'src/icon-1024.png'), (512, 'icon-512.png'), (512, 'maskable-512.png'), (192, 'icon-192.png'), (180, 'apple-touch-icon.png'), (32, 'favicon-32.png')]:
    img.resize((size, size), Image.NEAREST).save(out + name)
print('ok')
