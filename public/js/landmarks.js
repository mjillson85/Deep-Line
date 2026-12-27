// Painted landmarks that stand on the land, one picture each. Cut from the sheets in art/ by tools/cut-landmarks.py.
export const pictureURL = (k) => new URL(`../img/sights/${k}.webp`, import.meta.url).href;
