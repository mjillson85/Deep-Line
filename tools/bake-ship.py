"""Turns a detailed grey ship model into a light board piece: public/models/<name>.glb (a simple shape) + <name>.webp (its paint, seen from above).
The picture has three panels, top to bottom: shade / player-color mask / rim mask (r,g,b), fixed paint, surface normals.
Usage: python3 -I tools/bake-ship.py NAME MODEL.glb      (bow toward +x, up +y)"""
import sys, os
import numpy as np, trimesh, fast_simplification
from PIL import Image
from scipy import ndimage as nd
name, src = sys.argv[1:3]; TARGET = int(sys.argv[3]) if len(sys.argv) > 3 else 4000; out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models'); m = trimesh.load(src, force='mesh')
lo, hi = m.bounds; m.apply_translation([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2]); m.apply_scale(1 / (hi[0] - lo[0])); L, T, B = m.extents
P = 512; Q = int(np.ceil(P * B / L / 4) * 4); X, Z = np.meshgrid((np.arange(P) + .5) / P * L - L / 2, (np.arange(Q) + .5) / Q * B - B / 2); n = P * Q
o = np.c_[X.ravel(), np.full(n, T + 1), Z.ravel()]; loc, ray, tri = m.ray.intersects_location(o, np.tile([0., -1, 0], (n, 1)), multiple_hits=False)
hit = np.zeros(n, bool); hit[ray] = True; H = np.zeros(n); H[ray] = loc[:, 1]; N = np.tile([0., 1, 0], (n, 1)); N[ray] = m.face_normals[tri]
# soft shade: how much sky each spot sees
rng = np.random.default_rng(1); ao = np.zeros(n); K = 48; pts = loc + m.face_normals[tri] * .002
for _ in range(K):
    d = rng.normal(size=(len(pts), 3)); d /= np.linalg.norm(d, axis=1)[:, None]; d += m.face_normals[tri]; d /= np.linalg.norm(d, axis=1)[:, None]; ao[ray] += ~m.ray.intersects_any(pts, d)
hit, H, ao, N = hit.reshape(Q, P), H.reshape(Q, P), ao.reshape(Q, P) / K, N.reshape(Q, P, 3)
near = nd.distance_transform_edt(~hit, return_distances=False, return_indices=True); H, ao = H[tuple(near)], nd.gaussian_filter(ao[tuple(near)], 1); N = N[tuple(near)]
inside = nd.distance_transform_edt(np.pad(hit, 1))[1:-1, 1:-1] / P; shade = np.clip(.42 + .62 * ao, 0, 1)
hexed = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float); player, rim, fixed = np.zeros_like(H), np.zeros_like(H), np.zeros((Q, P, 3))
def paint(where, color=None, tint=0):  # a fixed color, or a share of the player's color
    player[where] = tint; rim[where] = 0; fixed[where] = 0 if color is None else hexed(color)
def shape(mask, r=2): return nd.gaussian_filter(mask.astype(float), r) > .5
CREAM, GLASS, DARK, BRASS = '#fff6e2', '#27435c', '#26303a', '#e2ab45'
paint(hit | True, tint=1)
if name == 'tug':
    band = shape(H > 0) & (inside < .036); r = np.hypot(X + .215, Z); house = shape((X > -.325) & (X < .245) & (np.abs(Z) < .148) & (H > .325)); cabin = shape((X > -.062) & (X < .235) & (np.abs(Z) < .14) & (H > .43))
    paint(house, tint=.42); paint(cabin, CREAM); paint(house & (X > .188) & (H < .5), GLASS); paint(r < .098, CREAM); paint(r < .079, tint=1); paint(r < .05, DARK); rim[band] = 1
print(name, 'size', np.round([L, T, B], 3), 'heights', np.round(np.percentile(H[hit], [5, 25, 50, 75, 95]), 3))
soft = lambda a: nd.gaussian_filter(a, .7); A = np.dstack([shade, soft(player), soft(rim)]) * 255; F = np.dstack([soft(fixed[..., i]) for i in range(3)]); Nn = np.dstack([soft(N[..., i]) for i in range(3)]); Nn /= np.linalg.norm(Nn, axis=2)[..., None]
Image.fromarray(np.clip(np.vstack([A, F, Nn * 127.5 + 127.5]), 0, 255).astype(np.uint8)).save(f'{out}/{name}.webp', lossless=True, quality=100, method=6)
v, f = fast_simplification.simplify(m.vertices.astype(np.float32), m.faces.astype(np.int32), target_count=TARGET, agg=4); low = trimesh.Trimesh(v, f); low.fix_normals(); low.export(f'{out}/{name}.glb', include_normals=True); print('triangles', len(low.faces), {e: os.path.getsize(f'{out}/{name}.{e}') for e in ('glb', 'webp')})
