// The size of Brick Town: one stud every 8 "tile units" (1/1024 of a z14 map tile, about
// 1.6 m at 48 degrees north). The baseplates on the ground (smoothart.js), the bricks of
// the walls and the roofs (brickroof.js) all use it, so every stud is the same size.
const WORLD = 2 ** 27; // z14 tile units around the world (16384 tiles of 8192)
const PITCH = 8; // tile units per stud

// Primary brick colours (red, blue, yellow, green, orange, white).
export const PALETTE = [[201, 26, 9], [0, 85, 191], [242, 205, 55], [35, 120, 65], [254, 138, 24], [236, 236, 230]];
// Metres between studs at a latitude.
export const pitchMetres = (lat) => (PITCH / WORLD) * 40075016.686 * Math.cos((lat * Math.PI) / 180);
