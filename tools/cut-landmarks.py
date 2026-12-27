"""Cuts a sheet of landmarks off its magenta background into public/img/sights/<name>.webp.
Usage: python3 tools/cut-landmarks.py SHEET ROW1 ROW2 ...   (each row is comma-separated names, left to right)"""
import sys, os
import cv2, numpy as np
im = cv2.imread(sys.argv[1]).astype(np.float32); rows = [r.split(',') for r in sys.argv[2:]]; H, W = im.shape[:2]
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'img', 'sights'); os.makedirs(out, exist_ok=True)
bg = np.median(np.concatenate([im[:8].reshape(-1, 3), im[-8:].reshape(-1, 3)]), 0); b, g, r = cv2.split(im)
key = np.clip((np.minimum(r, b) - g) / (min(bg[0], bg[2]) - bg[1]), 0, 1)              # how magenta each pixel is
a = np.clip((1 - key - .1) / .78, 0, 1); q = np.maximum(1 - key, .12)[..., None]; col = np.clip((im - bg * (1 - q)) / q, 0, 255)  # take the magenta back out of soft edges
spill = np.maximum(0, np.minimum(col[..., 0], col[..., 2]) - col[..., 1] * 1.04); col[..., 0] -= spill; col[..., 2] -= spill
# whole pieces, each given to the cell its middle falls in, so a wide subject is never sliced
_, lab, st, mid = cv2.connectedComponentsWithStats((cv2.dilate(a, np.ones((7, 7))) > .35).astype(np.uint8))
for j, row in enumerate(rows):
    for i, name in enumerate(row):
        ids = [k for k in range(1, len(st)) if st[k][4] > 150 and int(mid[k][0] * len(row) / W) == i and int(mid[k][1] * len(rows) / H) == j]
        m = np.isin(lab, ids) * a; ys, xs = np.nonzero(m > .3); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        rgba = np.dstack([col, m * 255])[y0:y1, x0:x1]; pre = rgba.copy(); pre[..., :3] *= rgba[..., 3:] / 255; k = 460 / max(pre.shape[:2]); pre = cv2.resize(pre, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC if k > 1 else cv2.INTER_AREA)
        al = np.clip(pre[..., 3:], 0, 255); pre[..., :3] = np.where(al > 4, pre[..., :3] * 255 / np.maximum(al, 1), 0); h, w = pre.shape[:2]; c = np.zeros((480, 480, 4), np.float32); c[(480 - h) // 2:(480 - h) // 2 + h, (480 - w) // 2:(480 - w) // 2 + w] = np.dstack([pre[..., :3], al])
        cv2.imwrite(f'{out}/{name}.webp', np.clip(c, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88]); print(name, x1 - x0, 'x', y1 - y0)
