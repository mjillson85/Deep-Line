"""Turns art/table.png and art/compass.png into the pictures the board uses."""
import cv2, numpy as np
from PIL import Image
t = cv2.cvtColor(cv2.imread('art/table.png'), cv2.COLOR_BGR2RGB); t = cv2.resize(t, (2048, 1152), interpolation=cv2.INTER_LANCZOS4)
t = np.clip(t.astype(np.float32) * 1.12, 0, 255); h, w = t.shape[:2]
x = np.minimum(np.arange(w), np.arange(w)[::-1]) / (w * .07); y = np.minimum(np.arange(h), np.arange(h)[::-1]) / (h * .09)
a = np.clip(np.minimum(x[None], y[:, None]), 0, 1); a = a * a * (3 - 2 * a); Image.fromarray((t * a[..., None] + np.array([12, 7, 4]) * (1 - a[..., None])).astype(np.uint8)).save('public/img/table.webp', quality=84)
c = cv2.cvtColor(cv2.imread('art/compass.png'), cv2.COLOR_BGR2RGB).astype(np.float32)
m = np.clip((np.minimum(c[..., 0], c[..., 2]) - c[..., 1]) / 235, 0, 1); al = np.clip((1 - m) * 1.15 - .08, 0, 1); rgb = np.where(al[..., None] > .02, (c - (1 - al[..., None]) * [255, 0, 255]) / np.maximum(al[..., None], .02), 0)
spill = np.maximum(0, np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]) * (al < .98); rgb[..., 0] -= spill; rgb[..., 2] -= spill * .6
o = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al * 255]).astype(np.uint8)); o.crop(o.getchannel('A').point(lambda v: 255 * (v > 8)).getbbox()).resize((512, 512), Image.LANCZOS).save('public/img/compass.webp', quality=88)
