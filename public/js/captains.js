// The eight captains: painted portraits in img/captains, numbered in this order.
export const CAPTAINS = ['Admiral Blubberworth', 'Commodore Pinkerton', 'Snorkel Pete', 'Professor Hoot', 'Sparks McFox', 'Granny Slowknot', 'Captain Pinchbeard', 'Gulpy Gus'].map((name) => ({ name }));
export const captainURL = (i) => new URL(`../img/captains/${((i | 0) % 8 + 8) % 8}.webp`, import.meta.url).href;
export const captain = (i) => `<img class="cap" src="${captainURL(i)}" alt="" draggable="false">`;
