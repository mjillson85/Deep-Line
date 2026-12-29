"""Paints public/img/<map>-land-2.webp and -sea-2.webp: real terrain and sea floor on each map's projection.
Usage: python3 tools/bake-terrain.py DATA_DIR   (needs numpy and opencv-python)
DATA_DIR holds shadedrelief.jpg (Natural Earth) and etopo1.jpg (NOAA), both from the basemap-data package on PyPI,
and ne_10m_land.json, ne_50m_rivers_lake_centerlines.json, ne_50m_lakes.json (Natural Earth vectors). All public domain."""
import json, sys, os
import cv2, numpy as np
D = sys.argv[1]; OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'img'); f32 = np.float32
# These numbers match tools/build-map.mjs: S, LON0, LAT0, [lon0, lon1, lat0, lat1], land width, sea width
MAPS = {'world': (.064, -112, 10, (-259.6, 83.7, -58.5, 69), 5120, 3072), 'atlantic': (.086, -41, 24, (-101, 19, -29, 67.5), 3072, 2048)}
merc = lambda lat: np.degrees(np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)))
unmerc = lambda m: np.degrees(2 * np.arctan(np.exp(np.radians(m))) - np.pi / 2)
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (5, 3, 1)], f32)
def gouache(img, size, keep):
    """Real relief turned into brushwork: flat dabs of color, a little of the true detail kept, and paper grain."""
    u = np.clip(img, 0, 255).astype(np.uint8); soft = cv2.edgePreservingFilter(u, flags=1, sigma_s=14, sigma_r=.22)
    d = cv2.xphoto.oilPainting(soft, size, 1).astype(f32) * .55 + cv2.xphoto.oilPainting(soft, size * 2, 1).astype(f32) * .45; d = cv2.GaussianBlur(d, (0, 0), .9)
    n = np.random.default_rng(3).normal(0, 1, u.shape[:2]).astype(f32); grain = cv2.GaussianBlur(n, (0, 0), 1.1) * 3.2 + cv2.GaussianBlur(n, (9, 1), 0) * 1.4 + cv2.resize(cv2.GaussianBlur(cv2.resize(n, None, fx=.05, fy=.05, interpolation=cv2.INTER_NEAREST), (0, 0), 2.2), u.shape[1::-1], interpolation=cv2.INTER_CUBIC) * 14
    return d * (1 - keep) + img * keep + grain[..., None]

relief = cv2.imread(D + '/shadedrelief.jpg'); etopo = cv2.imread(D + '/etopo1.jpg')
geo = lambda n: json.load(open(f'{D}/{n}.json'))['features']

def rings(g):
    return [] if not g else [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []
def lines(g):
    return [] if not g else [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []

for name, (S, LON0, LAT0, B, WL, WS) in MAPS.items():
    m0, m1 = merc(B[3]), merc(B[2])
    def sample(src, w):
        h = round(w * (m0 - m1) / (B[1] - B[0])); H, W = src.shape[:2]
        lon = B[0] + (np.arange(w) + .5) / w * (B[1] - B[0]); lat = unmerc(m0 + (np.arange(h) + .5) / h * (m1 - m0))
        pad = cv2.copyMakeBorder(src, 0, 0, 8, 8, cv2.BORDER_WRAP); x = ((lon + 180) % 360) / 360 * W - .5 + 8; y = (90 - lat) / 180 * H - .5
        return cv2.remap(pad, np.tile(x.astype(f32), (h, 1)), np.tile(y.astype(f32)[:, None], (1, w)), cv2.INTER_CUBIC)
    def pix(co, w):
        a = np.array(co, dtype=np.float64)[:, :2]; k = w / (B[1] - B[0]); return np.stack([(a[:, 0] - B[0]) * k, (m0 - merc(np.clip(a[:, 1], -85, 85))) * k], 1)
    def poly(img, feats, w, v, keep=lambda p: True):
        for ft in feats:
            if keep(ft['properties']):
                for pl in rings(ft['geometry']):
                    for off in (-360, 0): cv2.fillPoly(img, [np.round((pix(r, w) + [off * w / (B[1] - B[0]), 0]) * 16).astype(np.int32) for r in pl], v, cv2.LINE_AA, 4)

    # ---- land ----
    im = sample(relief, WL); h, w = im.shape[:2]; k = w / (B[1] - B[0]) * .064 / S
    mask = np.zeros((h, w), np.uint8); poly(mask, geo('ne_10m_land'), WL, 255); solid = cv2.erode(mask, np.ones((5, 5), np.uint8)) > 200
    # stretch the land's own colors out past the shore, so a simplified coastline never shows sea color on land
    _, lab = cv2.distanceTransformWithLabels((~solid).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(solid); idx = np.zeros(lab.max() + 1, np.int64); idx[lab[ys, xs]] = ys * w + xs; im = im.reshape(-1, 3)[idx[lab]].reshape(h, w, 3)
    a = im.astype(f32); tone = cv2.GaussianBlur(a, (0, 0), w / 700); lum = a.mean(2); shade = lum - cv2.GaussianBlur(lum, (0, 0), w / 420)
    # grade by climate: how green, how sandy and how icy the source is, onto the game's own palette
    b, g, r = cv2.split(tone); L = (b + g + r) / 3; warm = np.clip((r - g) / 34 + .32, 0, 1); ice = np.clip((L - 205) / 28, 0, 1) * np.clip((b - r + 14) / 20, 0, 1); hi = np.clip((L - 120) / 90, 0, 1)
    mix = lambda p, q, t: p + (q - p) * t[..., None]
    green = mix(np.broadcast_to(hexc('#5b8c4a'), a.shape), np.broadcast_to(hexc('#abc274'), a.shape), hi); sand = mix(np.broadcast_to(hexc('#c79a63'), a.shape), np.broadcast_to(hexc('#ecd5a6'), a.shape), hi)
    out = mix(green, sand, warm); lat = unmerc(m0 + (np.arange(h) + .5) / h * (m1 - m0)); cold = np.clip((np.abs(lat) - 58) / 14, 0, 1).astype(f32)[:, None] * np.ones((1, w), f32)
    out = mix(out, np.broadcast_to(hexc('#dfe6d2'), a.shape), cold * .62); out = mix(out, np.broadcast_to(hexc('#fbfdff'), a.shape), ice)
    out = out * (1 + np.clip(shade / 70, -.3, .2) * .8)[..., None]; out = out * .9 + a * .1; out = gouache(out, max(3, round(w / 1000)), .3)
    # rivers and lakes
    wat = np.zeros((h, w), np.uint8); rim = np.zeros((h, w), np.uint8)
    for ft in geo('ne_50m_rivers_lake_centerlines'):
        sr = ft['properties'].get('scalerank', 9)
        if sr > (3 if name == 'world' else 4) or 'Lake' in str(ft['properties'].get('featurecla')): continue
        wd = max(1, round((3.2 - sr * .45) * w / 5120 * (1 if name == 'world' else 1.9)))
        for l in lines(ft['geometry']):
            if len(l) > 1:
                for off in (-360, 0):
                    p = np.round((pix(l, w) + [off * w / (B[1] - B[0]), 0]) * 16).astype(np.int32); cv2.polylines(rim, [p], False, 255, wd + 2, cv2.LINE_AA, 4); cv2.polylines(wat, [p], False, 255, wd, cv2.LINE_AA, 4)
    poly(wat, geo('ne_50m_lakes'), w, 255, lambda p: p.get('scalerank', 9) <= 4); rim = np.maximum(rim, cv2.dilate(wat, np.ones((3, 3), np.uint8)))
    out = mix(out, out * .86, rim.astype(f32) / 255); out = mix(out, np.broadcast_to(hexc('#5c9db8'), a.shape), wat.astype(f32) / 255 * .8)
    far = cv2.distanceTransform((~solid).astype(np.uint8), cv2.DIST_L2, 5) > w / 130; out[far] = hexc('#79ad55') # open water is never seen on this layer
    cv2.imwrite(f'{OUT}/{name}-land-2.webp', np.clip(out, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 80])

    # ---- sea floor ----
    im = sample(etopo, WS); h, w = im.shape[:2]; land = np.zeros((h, w), np.uint8); poly(land, geo('ne_10m_land'), WS, 255); solid = cv2.erode(cv2.bitwise_not(land), np.ones((5, 5), np.uint8)) > 200
    _, lab = cv2.distanceTransformWithLabels((~solid).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(solid); idx = np.zeros(lab.max() + 1, np.int64); idx[lab[ys, xs]] = ys * w + xs; a = im.reshape(-1, 3)[idx[lab]].reshape(h, w, 3).astype(f32)
    shallow = cv2.GaussianBlur(np.clip((a[..., 1] * .75 + a[..., 2] * .25) / 215, 0, 1), (0, 0), w / 900); lum = a.mean(2); shade = lum - cv2.GaussianBlur(lum, (0, 0), w / 260); shade = cv2.GaussianBlur(shade, (0, 0), w / 3400)
    stops = [(0, '#14406e'), (.35, '#1b5285'), (.6, '#256798'), (.8, '#4590b2'), (1, '#83c0c6')]; out = np.stack([np.interp(shallow, [s for s, _ in stops], [hexc(c)[i] for _, c in stops]) for i in range(3)], 2).astype(f32)
    out = out * (1 + np.clip(shade / 95, -.3, .3) * .5)[..., None]; out = gouache(out, max(4, round(w / 500)), .15)
    far = cv2.distanceTransform((~solid).astype(np.uint8), cv2.DIST_L2, 5) > w / 100; out[far] = hexc('#2b8ccb')
    cv2.imwrite(f'{OUT}/{name}-sea-2.webp', np.clip(out, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 78])
    print(name, WL, h)
