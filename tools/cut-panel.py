"""Cuts the leather-and-brass panel off its magenta sheet: art/panel.jpg -> public/img/panel.webp, used by style.css as a nine-slice border."""
import numpy as np
from PIL import Image
from scipy import ndimage as nd
im = Image.open('art/panel.jpg').convert('RGB'); a = np.asarray(im).astype(float); pink = (a[..., 0] - a[..., 1] > 90) & (a[..., 2] - a[..., 1] > 90)
lab, n = nd.label(~pink); big = np.argmax(nd.sum(~pink, lab, range(1, n + 1))) + 1; m = nd.binary_fill_holes(lab == big); ys, xs = np.where(m); box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
near = nd.distance_transform_edt(~nd.binary_erosion(m, iterations=3), return_distances=False, return_indices=True); clean = a[tuple(near)] # no pink left on the rim
warm = np.clip((clean[..., 0] - clean[..., 2]) / 40, 0, 1)[..., None]; clean = np.clip(clean * (1.42 * warm + 1.45 * (1 - warm)) * (warm * np.array([1.04, 1, .92]) + (1 - warm) * np.array([.92, 1.02, 1.22])), 0, 255) # brighter brass, bluer leather
grey = clean.mean(2, keepdims=True); clean = np.where(warm > .3, (grey + (clean - grey) * .78) * .84, clean * np.array([.82, .86, .8])) # quieter than the board's own frame
alpha = nd.gaussian_filter(nd.binary_erosion(m, iterations=1).astype(float), .8) * 255; out = Image.fromarray(np.dstack([clean, alpha]).astype(np.uint8)).crop(box); print('cut', out.size, 'from', im.size)
k = 1200 / out.width; out = out.resize((1200, round(out.height * k)), Image.LANCZOS); out.save('public/img/panel.webp', quality=90, method=6); print(out.size)
w, h = out.size; out.convert('RGB').crop((90, 90, w - 90, h - 90)).save('public/img/leather.webp', quality=82, method=6) # the plain middle, stretched behind the tray so no seam shows
