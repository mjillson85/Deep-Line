// Colours and symbols shared by the 3D board and the cards. Symbols carry the colour for colour-blind players.
// Player colors stay clear of the card colors, so a cable never looks like an empty route.
export const PLAYER = ['#ff4b9f', '#c4f032', '#2fe3e0', '#ff9420', '#ffffff'];
export const CARD = {
  R: { name: 'red', hex: '#d2333c', ink: '#fff', path: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z' },
  O: { name: 'orange', hex: '#ee7f22', ink: '#2b1400', path: 'M12 4L21 20H3z' },
  Y: { name: 'yellow', hex: '#f2c12e', ink: '#2b2100', path: 'M5 5h14v14H5z' },
  G: { name: 'green', hex: '#2f9550', ink: '#fff', path: 'M12 2L20 12L12 22L4 12z' },
  B: { name: 'blue', hex: '#2b78cf', ink: '#fff', path: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z' },
  V: { name: 'violet', hex: '#8450c4', ink: '#fff', path: 'M12 2l3 6.9 7.4.7-5.6 5 1.7 7.4L12 18.1 5.5 22l1.7-7.4-5.6-5L9 8.9z' },
  K: { name: 'black', hex: '#24282d', ink: '#fff', path: 'M3 6h18v4H3zM3 14h18v4H3z' },
  W: { name: 'white', hex: '#f6f2e6', ink: '#24282d', path: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 8a4 4 0 1 1 0 8a4 4 0 0 1 0-8z' },
  '*': { name: 'repair ship', hex: '#0fa3a3', ink: '#fff', path: 'M2 14h20l-3 6H5zM8 8h6v5H8zM16 4h1.5v9H16z' },
};
export const TROUBLE = {
  shark: { name: 'shark', a: 'A shark', acts: 'is circling', hit: 'bit through', path: 'M2 17c5-1 7-11 16-14c-2 5-1 10 4 14zM2 19q3 2 5 0q3 2 5 0q3 2 5 0q3 2 5 0v2q-3 2-5 0q-3 2-5 0q-3 2-5 0q-3 2-5 0z' },
  storm: { name: 'storm', a: 'A storm', acts: 'is building over', hit: 'snapped', path: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM5 15C1 6 9 1 20 3C13 4 9 6 8 10zM19 9c4 9-4 14-15 12c7-1 11-3 12-7z' },
  anchor: { name: 'ship anchor', a: 'A dragging anchor', acts: 'is drifting toward', hit: 'tore up', path: 'M12 1a3.5 3.5 0 0 1 1.7 6.5V9H17v2.5h-3.3v7.2c2.6-.5 4.3-2 4.8-4.2L16.8 15l2.4-4.5L22 14.5l-1.4-.2C19.8 19 16.5 22 12 22s-7.8-3-8.6-7.7L2 14.5l2.8-4L7.2 15l-1.7-.5c.5 2.2 2.2 3.7 4.8 4.2v-7.2H7V9h3.3V7.5A3.5 3.5 0 0 1 12 1z' },
};
