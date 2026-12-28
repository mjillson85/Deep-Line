"""Cuts whole cards off a magenta sheet into public/img/cards/<name>.webp.
Usage: python3 tools/cut-cards.py SHEET ROW1 [ROW2 ...]   (each row is comma-separated names, left to right)
Names that are numbers are captains and go to public/img/captains instead."""
import sys, os
import cv2, numpy as np
im = cv2.imread(sys.argv[1]); rows = [r.split(',') for r in sys.argv[2:]]; H, W = im.shape[:2]; f = im.astype(int)
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'img', 'cards'); os.makedirs(out, exist_ok=True)
solid = ((np.minimum(f[..., 0], f[..., 2]) - f[..., 1]) < 120).astype(np.uint8); _, _, st, mid = cv2.connectedComponentsWithStats(cv2.morphologyEx(solid, cv2.MORPH_CLOSE, np.ones((9, 9))))
for j, row in enumerate(rows):
    for i, name in enumerate(row):
        ids = [k for k in range(1, len(st)) if int(mid[k][0] * len(row) / W) == i and int(mid[k][1] * len(rows) / H) == j]; x, y, w, h, _ = st[max(ids, key=lambda k: st[k][4])]
        c = im[y + 6:y + h - 6, x + 6:x + w - 6]
        if name == 'O': # nudge the octopus from coral to true orange, well clear of the red card
            q = cv2.cvtColor(c, cv2.COLOR_BGR2HSV); q[..., 0] = (q[..., 0].astype(int) + 7) % 180; c = cv2.cvtColor(q, cv2.COLOR_HSV2BGR)
        if name.isdigit():
            cv2.imwrite(f'{out}/../captains/{name}.webp', c, [cv2.IMWRITE_WEBP_QUALITY, 88]); print('captain', name, w, 'x', h); continue
        ch, cw = c.shape[:2]; want = round(cw * 4 / 3) # taller cards are trimmed to the same shape, around the middle
        if ch > want + 8: c = c[(ch - want) // 2:(ch - want) // 2 + want]
        cv2.imwrite(f'{out}/{name}.webp', cv2.resize(c, (300, 400), interpolation=cv2.INTER_AREA if c.shape[1] > 300 else cv2.INTER_CUBIC), [cv2.IMWRITE_WEBP_QUALITY, 86]); print(name, w, 'x', h)
