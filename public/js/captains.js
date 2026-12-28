// The eight captains: painted portraits in img/captains, numbered in this order.
export const CAPTAINS = ['Old Barnaby', 'Captain Odalys', 'Finn the diver', 'Chief Tanaka', 'Sparks', 'Nana Wick', 'Baron Brine', 'Kai Stormcoat'].map((name) => ({ name }));
export const captainURL = (i) => new URL(`../img/captains/${((i | 0) % 8 + 8) % 8}.webp`, import.meta.url).href;
export const captain = (i) => `<img class="cap" src="${captainURL(i)}" alt="" draggable="false">`;
