# Sharks & Cables

Called Deep Line until December 2026, so the repo, the server address and some names in the code still say that.

A 3D route-building board game about rival undersea cable companies. 2 to 5 players, online or solo against bots.

## Run it

Needs Node 18 or newer.

    npm install
    npm start

Open http://localhost:3000. The console also prints an address for other devices on the same Wi-Fi.
To play with friends elsewhere, deploy it (render.yaml and Dockerfile are included), then use "Play online" and share the invite link.

## Layout

| Path | What it does |
| --- | --- |
| shared/engine.js | All the rules. Runs on the server and in the browser |
| shared/bots.js | Computer players. They only see what a human would |
| shared/maps/ | Generated World and Atlantic maps. Edit tools/build-map.mjs, then `npm run map` |
| server/ | Express and Socket.IO rooms, adapted from vegas-poker |
| public/img/ | Terrain and sea floor pictures. Rebuild with tools/bake-terrain.py |
| public/js/board.js | Three.js board, cable laying, camera |
| public/js/main.js | Screens, cards, turn flow |
| test/ | `npm test`: rules, 300 bot games, one full online game |

`npm run solo` writes dist-solo/, a version with no server that plays against bots only.

## Two maps

World is the main game, made for PCs: 47 ports, 45 cable each (40 with five players), with no line ever leaving the edge. Atlantic is the quick one, and the default on phones: 32 ports, 33 cable each. In an online room the host picks the map, and whether there is trouble at sea.

Trouble: one shark, storm or anchor at a time goes after a cable that is already laid. Whoever is in last place on the score track chooses which rival's cable it goes after (with 3 or more players, not the company hit last time; a shared last place goes to whoever of them plays later; if they don't choose by the end of their turn the sea picks at random). It is announced a full round before it strikes. Protecting costs 1 repair ship or 2 matching cards; mending costs 1 repair ship or 3 matching cards. Neither uses up a turn.

## Balance

Rules review, December 2026: route scoring flattened to 1, 2, 4, 6, 8, 10 and contracts pay 1.5 points per cable of their shortest path, so finishing contracts beats grabbing long routes. Later players start with extra cards. If everyone passes in a row the game ends.

Fun review, late December 2026 (bots only, 400 games per row, World, trouble on; see bench/fun.mjs):

- Taking cards is now 3 a turn instead of 2 (the host can pick 2 in the room for a slower game), and repair ships are never dealt face-up (they are shuffled back into the mystery pile), which removes the 'a face-up ship is your whole draw' rule and the three-ship sweep. Turns per player fell from 32/30/28/26 to 24/22/21/20 for 2/3/4/5 players, and the share of turns spent drawing from about 66% to about 55% (50% on Atlantic), with the same number of routes laid.
- Rule changes are checked with `node tools/simulate.mjs 100 world`, which plays bot-only games and prints length, margins, contracts, trouble and leases. Three matching face-up cards swap the row, leases rescue blocked contracts, and protecting costs 1 to 3 cards by length. Needing all six continents with 2 or 3 players was tried and dropped: only about a quarter of games had a winner.
- Trouble is aimed by whoever is in last place instead of falling at random, so it is something players do to each other and it leans against the leader. Bots protect about 70% of aimed cables, up from about 30%.
- Tried and dropped: a free mystery card for laying a route (only 5 points less drawing, and the first seat gained), and bigger head starts (no measurable effect).
- Hard bots beat a table of medium bots 55/36/27/23% of the time on World against a fair 50/33/25/20 (before: 54/40/25/27), so their margin is thin; on Atlantic at 3 and 4 players they are level with medium, as they were before.

## Cameras

"Play online" also lists open games anyone can join. Those have no cameras, mics or typed chat, and players never connect directly to each other. Private rooms are never listed.

In an online room, use Turn on camera and Turn on mic in the room screen or the menu, or the small buttons on your own portrait. Tap someone else's portrait to mute or hide them, just for you.
public/js/media.js is vegas-poker's camera code, with device picking and failure notices added. Video goes directly between players, up to 480x360.

- Browsers only allow cameras on HTTPS or localhost. Friends joining by a plain http://192.168... address can play but not turn a camera on.
- Some strict networks need a relay. Set TURN_URL, TURN_USERNAME and TURN_CREDENTIAL (see render.yaml).

## Credits

Room, server and camera code adapted from [vegas-poker](https://github.com/Guinnessstache/vegas-poker) by GuinnessStache (MIT).
Landmark, card and captain paintings generated with Gemini by Matt; the sheets are in art/ and tools/cut-landmarks.py cuts them out.
Coastlines, borders, rivers, lakes and land relief from Natural Earth, sea floor from NOAA's ETOPO1 (all public domain), baked onto each map by tools/bake-terrain.py. Fonts: Jost and Righteous (SIL Open Font License).

## Windows app

`tools/installer.nsi` makes the one-file Windows installer from it.

`node tools/build-desktop.mjs` (add `darwin` for Mac) builds it into release/ (needs `npm install`). desktop/ holds the window, icon and permissions. Solo play works offline; online rooms use the website's server. Raise BUILD in shared/version.js when rules or maps change, and update the server and the app together.
