import atlantic from './maps/atlantic.js';
import world from './maps/world.js';
for (const m of [atlantic, world]) m.CITY = Object.fromEntries(m.CITIES.map((c) => [c.id, c]));
export const MAPS = { world, atlantic };
export const mapOf = (id) => MAPS[id] || atlantic;
