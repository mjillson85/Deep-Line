// Which continent each port belongs to, and the race to link them.
const lists = {
  world: { Asia: 'bom cmb jkt hkg mnl sha tyo mus', Oceania: 'per drw syd akl gum fij hnl tah eas', 'North America': 'anc sea sfo aca pan sju mia nol nyc stj', 'South America': 'gal lim val hor bue rio rec ccs', Europe: 'rey sou brg lis azo', Africa: 'can dak lag lua cpt mom mru' },
  atlantic: { 'North America': 'nuk stj hal bos nyc cha bmu mia hav nol ver cun kin sju pan', 'South America': 'ccs cay for rec rio', Europe: 'rey brg dub lon lis azo', Africa: 'cas can cav dak acc lua' },
};
export const RACE = { world: 5, atlantic: 4 };  // continents to link with one unbroken network. All six on the World was tested: with 2 or 3 players almost nobody got there
export const RACE_POINTS = [10, 5];             // first and second company to do it
export const CONTINENT = Object.fromEntries(Object.entries(lists).map(([m, l]) => [m, Object.fromEntries(Object.entries(l).flatMap(([k, v]) => v.split(' ').map((c) => [c, k])))]));

// The most continents this company has joined in one network, as a Set of names, with the network's cities.
export function reach(owner, seat, map, ROUTES) {
  const next = {}; for (const r of ROUTES) if (owner[r.id] === seat) { (next[r.a] ||= []).push(r.b); (next[r.b] ||= []).push(r.a); }
  let best = { names: new Set(), cities: new Set() }; const seen = new Set();
  for (const c in next) {
    if (seen.has(c)) continue; const q = [c], names = new Set(), cities = new Set([c]); seen.add(c);
    while (q.length) { const x = q.pop(); names.add(CONTINENT[map][x]); for (const n of next[x]) if (!seen.has(n)) { seen.add(n); cities.add(n); q.push(n); } }
    if (names.size > best.names.size) best = { names, cities };
  }
  return best;
}
