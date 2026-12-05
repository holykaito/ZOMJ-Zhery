"""Cut Toàn's map art (art-src/map/*.png) into game-ready WebP files in src/assets/map/.
Run: python3 scripts/build-map-assets.py   (needs Pillow + numpy). Sizes are 2x the in-game size."""
from PIL import Image, ImageEnhance, ImageFilter
import numpy as np, os, json

SRC, OUT = 'art-src/map', 'src/assets/map'
os.makedirs(OUT, exist_ok=True)
TILE = 32  # game px per tile (scenes/layout.ts)
meta = {}

def clean(im):
    a = np.array(im.convert('RGBA'))
    al = a[..., 3]
    al[al < 110] = 0  # kill the coloured matting halo
    # drop stray specks (bits of neighbouring cells / halo): erode then dilate the mask
    m = Image.fromarray(((al > 0) * 255).astype('uint8')).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MaxFilter(21))
    al[np.array(m) == 0] = 0
    a[..., 3] = al
    return Image.fromarray(a)

def trim(im):
    bb = im.getchannel('A').getbbox()
    return im.crop(bb) if bb else im

def save(name, im, width_px):
    """width_px = in-game width; stored at 2x."""
    w = int(width_px * 2)
    h = round(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    im.save(f'{OUT}/{name}.webp', 'WEBP', quality=86, method=6)
    meta[name] = [w // 2, h / 2]

def gridcell(sheet, r, c, n):
    s = sheet.width / n
    return trim(clean(sheet.crop((round(c * s), round(r * s), round((c + 1) * s), round((r + 1) * s)))))

def components(sheet, n):
    """Split a sheet into objects: label blobs of a dilated alpha mask (1/4 res) and key them by the grid cell
    of their centre. Objects may overflow their nominal cell, so a fixed grid crop is not enough."""
    a = np.array(clean(sheet))
    small = Image.fromarray(((a[..., 3] > 0) * 255).astype('uint8')).resize((sheet.width // 4, sheet.height // 4))
    small = small.filter(ImageFilter.MaxFilter(5))
    m = np.array(small) > 0
    lab = np.zeros(m.shape, int); cur = 0; boxes = {}
    H, W = m.shape
    for y0 in range(H):
        for x0 in range(W):
            if m[y0, x0] and not lab[y0, x0]:
                cur += 1; st = [(y0, x0)]; lab[y0, x0] = cur; ys = []; xs = []
                while st:
                    y, x = st.pop(); ys.append(y); xs.append(x)
                    for yy, xx in ((y+1, x), (y-1, x), (y, x+1), (y, x-1)):
                        if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = cur; st.append((yy, xx))
                if len(ys) > 60:
                    boxes[cur] = (min(xs), min(ys), max(xs) + 1, max(ys) + 1, len(ys))
    cellw = sheet.width / n
    out = {}
    for k, (x0, y0, x1, y1, size) in boxes.items():
        key = (int(((y0 + y1) / 2 * 4) // cellw), int(((x0 + x1) / 2 * 4) // cellw))
        if key in out and out[key][1] >= size: continue
        mask = Image.fromarray(((lab == k) * 255).astype('uint8')).resize((sheet.width, sheet.height))
        obj = a.copy(); obj[..., 3] = np.where(np.array(mask) > 0, obj[..., 3], 0)
        out[key] = (trim(Image.fromarray(obj)), size)
    return {k: v[0] for k, v in out.items()}

a1 = components(Image.open(f'{SRC}/asset1.png'), 4)
a2 = Image.open(f'{SRC}/asset2.png')  # objects touch here, so a plain grid crop works better
T = TILE
for name, ((r, c), w) in {
    'rock_big': ((0, 0), 1.6 * T), 'rock_mid': ((0, 1), 1.3 * T), 'rock_small': ((0, 2), 0.9 * T), 'lantern': ((0, 3), 0.95 * T),
    'sakura_big': ((1, 0), 2.3 * T), 'sakura_small': ((1, 1), 1.8 * T), 'bush': ((1, 2), 1.1 * T), 'bush_flower': ((1, 3), 1.1 * T),
    'torii_red': ((2, 0), 2.6 * T), 'torii_blue': ((2, 1), 2.6 * T), 'bridge': ((2, 2), 2.75 * T), 'wall': ((2, 3), 1.6 * T),
    'grass': ((3, 0), 0.9 * T), 'fern': ((3, 1), 1.0 * T), 'petals': ((3, 2), 0.9 * T), 'bamboo_small': ((3, 3), 1.1 * T),
}.items():
    save(name, a1[(r, c)], w)
for name, ((r, c), w) in {
    'tree_round': ((0, 0), 1.6 * T), 'tree_conifer': ((0, 1), 1.45 * T), 'tree_pine': ((0, 2), 1.6 * T), 'tree_maple': ((0, 3), 1.6 * T),
    'tree_cluster': ((1, 0), 1.75 * T), 'stump': ((1, 1), 1.0 * T), 'log': ((1, 2), 1.2 * T), 'bamboo': ((1, 3), 1.5 * T),
    'mushroom': ((2, 0), 0.9 * T), 'flowers': ((2, 1), 0.9 * T), 'pampas': ((2, 2), 1.1 * T), 'lotus': ((2, 3), 1.1 * T),
    'shimenawa': ((3, 0), 1.2 * T), 'jizo': ((3, 1), 0.9 * T), 'fence': ((3, 2), 1.1 * T), 'sign': ((3, 3), 1.0 * T),
}.items():
    save(name, gridcell(a2, r, c, 4), w)

# Towers: 2x2 sheets -> row 0 red, row 1 blue; col 0 front, col 1 back.
for kind, w in (('guard', 3.0 * T), ('king', 4.6 * T)):
    sh = components(Image.open(f'{SRC}/tower_{kind}.png'), 2)
    for side, row, col in ((1, 0, 0), (0, 1, 1)):  # enemy: red front (faces the player); player: blue back (faces the river)
        im = sh[(row, col)]
        save(f'tower_{side}_{kind}', im, w)
        # ruined version: Toàn's broken-shrine sheets, a little greyer and darker
        br = components(Image.open(f'{SRC}/tower_{kind}_broken.png'), 2)[(row, col)]
        br = ImageEnhance.Color(br).enhance(0.6)
        br = ImageEnhance.Brightness(br).enhance(0.82)
        save(f'tower_{side}_{kind}_broken', br, w)

# Ground: crop the base map so its lanes line up with the game's bridges (x 3.5 / 14.5) and its river with y 16.
m = Image.open(f'{SRC}/map.png').convert('RGB')
lane_l, lane_r, river_y = 197, 738, 835  # measured centres in map.png px
s = (14.5 - 3.5) / (lane_r - lane_l)      # tiles per px
x0, y0 = lane_l - 3.5 / s, river_y - 16 / s
ground = m.crop((round(x0), round(y0), round(x0 + 18 / s), round(y0 + 32 / s))).resize((18 * T * 2, 32 * T * 2), Image.LANCZOS)
ground.save(f'{OUT}/ground.webp', 'WEBP', quality=82, method=6)

# Full base map (field + its own stone border), used under the decorative frame; and a grass tile for the frame.
m.save(f'{OUT}/map_full.webp', 'WEBP', quality=80, method=6)
g = m.crop((262, 70, 646, 300))
g = np.array(g); g = np.concatenate([g, g[:, ::-1]], axis=1); g = np.concatenate([g, g[::-1]], axis=0)
g = Image.fromarray(g).resize((384, 230), Image.LANCZOS)
ImageEnhance.Brightness(g).enhance(0.82).save(f'{OUT}/grass_tile.webp', 'WEBP', quality=80, method=6)
meta['map_full'] = [round(m.width * 11 * TILE / (738 - 197), 2), round(m.height * 11 * TILE / (738 - 197), 2)]

# Water: a clean strip of the map's river, mirrored so it tiles seamlessly left-right.
w = m.crop((250, 806, 690, 864))
w = Image.fromarray(np.concatenate([np.array(w), np.array(w)[:, ::-1]], axis=1))
w = w.resize((round(w.width * 96 * 2 / w.height / 2), 96), Image.LANCZOS)  # 3 tiles tall at 1x
w.save(f'{OUT}/water.webp', 'WEBP', quality=84, method=6)
# Bank stones: the map's stone river edge, mirrored to tile.
b = m.crop((250, 779, 690, 803))
b = Image.fromarray(np.concatenate([np.array(b), np.array(b)[:, ::-1]], axis=1))
b = b.resize((round(b.width * 14 / b.height), 14), Image.LANCZOS)
b.save(f'{OUT}/bank.webp', 'WEBP', quality=84, method=6)

json.dump(meta, open(f'{OUT}/sizes.json', 'w'), indent=0)
print('ok', len(meta), 'sprites;', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'KB')
