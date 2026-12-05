"""Cut Toàn's map art (art-src/map/*.png) into game-ready WebP files in src/assets/map/.
Run: python3 scripts/build-map-assets.py   (needs Pillow + numpy). Sizes are 2x the in-game size."""
from PIL import Image, ImageEnhance, ImageFilter
import numpy as np, os, json

SRC, OUT = 'art-src/map/themes', 'src/assets/map'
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

def components(sheet, n, dil=5):
    """Split a sheet into objects: label blobs of a dilated alpha mask (1/4 res) and key them by the grid cell
    of their centre. Objects may overflow their nominal cell, so a fixed grid crop is not enough."""
    a = np.array(clean(sheet))
    small = Image.fromarray(((a[..., 3] > 0) * 255).astype('uint8')).resize((sheet.width // 4, sheet.height // 4))
    small = small.filter(ImageFilter.MaxFilter(dil))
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


import json
sizes = json.load(open(f'{OUT}/sizes.json'))
T = TILE
SLOTS = {
    'rock_big': ((0, 0), 1.6 * T), 'rock_mid': ((0, 1), 1.3 * T), 'rock_small': ((0, 2), 0.9 * T), 'lantern': ((0, 3), 0.95 * T),
    'sakura_big': ((1, 0), 2.3 * T), 'sakura_small': ((1, 1), 1.8 * T), 'bush': ((1, 2), 1.1 * T), 'bush_flower': ((1, 3), 1.1 * T),
    'torii_red': ((2, 0), 2.6 * T), 'torii_blue': ((2, 1), 2.6 * T), 'bridge': ((2, 2), 2.75 * T), 'wall': ((2, 3), 1.6 * T),
    'grass': ((3, 0), 0.9 * T), 'fern': ((3, 1), 1.0 * T), 'petals': ((3, 2), 0.9 * T), 'bamboo_small': ((3, 3), 1.1 * T),
}
QS = 70  # theme art is stored a little lighter than the base art (4 extra themes)
def save2(name, im, width_px, scale=2):
    w = int(width_px * scale); h = round(im.height * w / im.width)
    im.resize((w, h), Image.LANCZOS).save(f'{OUT}/{name}.webp', 'WEBP', quality=QS, method=6)
    sizes[name] = [w // scale, h / scale]
for th in (1, 2, 3, 4):
    sheet = Image.open(f'{SRC}/{th}_asset.png'); a = components(sheet, 4); fine_cache = None
    for name, ((r, c), w) in SLOTS.items():
        cell = sheet.width / 4
        if (r, c) in a and a[(r, c)].width > cell * 0.3 and a[(r, c)].height > cell * 0.3: save2(f'{name}_t{th}', a[(r, c)], w)
        else:
            # touching objects were merged: redo with a lighter dilation
            fine = components(sheet, 4, 3)
            save2(f'{name}_t{th}', fine[(r, c)] if (r, c) in fine else trim(clean(sheet.crop((round(c * cell), round(r * cell), round((c + 1.2) * cell), round((r + 1) * cell))))), w); print('blob', th, name)
    m = Image.open(f'{SRC}/{th}_map.png').convert('RGB')
    m.save(f'{OUT}/map_full_t{th}.webp', 'WEBP', quality=62, method=6)
    sizes[f'map_full_t{th}'] = sizes['map_full']
    g = np.array(m.crop((262, 70, 646, 300))); g = np.concatenate([g, g[:, ::-1]], axis=1); g = np.concatenate([g, g[::-1]], axis=0)
    ImageEnhance.Brightness(Image.fromarray(g).resize((384, 230), Image.LANCZOS)).enhance(0.82).save(f'{OUT}/grass_tile_t{th}.webp', 'WEBP', quality=62, method=6)
    w = m.crop((250, 806, 690, 864)); w = Image.fromarray(np.concatenate([np.array(w), np.array(w)[:, ::-1]], axis=1))
    w.resize((round(w.width * 96 * 2 / w.height / 2), 96), Image.LANCZOS).save(f'{OUT}/water_t{th}.webp', 'WEBP', quality=70, method=6)
    b = m.crop((250, 779, 690, 803)); b = Image.fromarray(np.concatenate([np.array(b), np.array(b)[:, ::-1]], axis=1))
    b.resize((round(b.width * 14 / b.height), 14), Image.LANCZOS).save(f'{OUT}/bank_t{th}.webp', 'WEBP', quality=70, method=6)
json.dump(sizes, open(f'{OUT}/sizes.json', 'w'), indent=0)
print('ok')
