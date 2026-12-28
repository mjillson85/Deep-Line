// Painted cards, one picture each, cut from the sheets in art/ by tools/cut-cards.py.
const src = (k) => new URL(`../img/cards/${k === '*' ? 'S' : k}.webp`, import.meta.url).href;
if (typeof Image !== 'undefined') for (const k of ['R', 'O', 'Y', 'G', 'B', 'V', 'K', 'W', 'S', 'back', 'post']) new Image().src = src(k); // ready before the first deal
export const art = (k) => `<img class="art" src="${src(k)}" alt="" draggable="false">`;
