// The Ternwing archipelago: islands, the home runway, landmarks and the
// ring route. Terrain height is one analytic function, so physics, the
// renderer and the minimap all agree about where the ground is.

import { clamp, fbm, seededRandom, smoothstep } from "./math3d.js";

export const WORLD_RADIUS = 6800;
export const SEA_LEVEL = 0;

// The home strip runs north-south on Tern Island. Heading 360 takes off
// over the bay; heading 180 comes back over the village.
export const RUNWAY = {
  x: 0,
  zNorth: -520,
  zSouth: 520,
  halfWidth: 34,
  elevation: 22,
  heading: 0,
};

export const ISLANDS = [
  { name: "Tern Island", x: 0, z: 0, radius: 1250, height: 96, seed: 11 },
  { name: "Ember Peak", x: -2700, z: -2400, radius: 1500, height: 470, seed: 23, volcano: true },
  { name: "Palm Cay", x: 2100, z: -1500, radius: 950, height: 74, seed: 37 },
  { name: "Gull Rock", x: 2900, z: 900, radius: 820, height: 118, seed: 41 },
  { name: "Mango Isle", x: -2300, z: 1300, radius: 1050, height: 88, seed: 53 },
  { name: "Far Lantern", x: 600, z: -3600, radius: 900, height: 132, seed: 67 },
  { name: "Turtle Atoll", x: -900, z: 3300, radius: 1150, height: 46, seed: 71 },
  { name: "Windward", x: 3600, z: -3200, radius: 1100, height: 150, seed: 83 },
  { name: "Saltmarsh", x: -3800, z: -500, radius: 900, height: 58, seed: 97 },
];

export const LIGHTHOUSE = { x: 585, z: -3450, name: "Far Lantern light" };
export const VILLAGE = { x: 330, z: 640, name: "Tern Village" };
export const CARGO_TARGET = { x: 2050, z: -1420, radius: 130, name: "Palm Cay dock" };

// Eight gates that teach the whole map: out over the bay, around Ember
// Peak's shoulder, across to Palm Cay, then home down the strip.
export const RING_ROUTE = [
  { x: 0, y: 260, z: -1150, radius: 95 },
  { x: -850, y: 340, z: -1900, radius: 90 },
  { x: -1850, y: 430, z: -2250, radius: 88 },
  { x: -1150, y: 380, z: -3150, radius: 90 },
  { x: 350, y: 330, z: -3350, radius: 92 },
  { x: 1550, y: 300, z: -2400, radius: 90 },
  { x: 2050, y: 260, z: -1250, radius: 92 },
  { x: 900, y: 230, z: -500, radius: 95 },
];

function islandHeight(island, x, z) {
  const dx = x - island.x;
  const dz = z - island.z;
  const dist = Math.hypot(dx, dz);
  const t = dist / island.radius;
  if (t > 1.35) return -40;
  const dome = Math.max(0, 1 - t * t);
  const ridge = fbm(x * 0.0016 + island.seed, z * 0.0016 - island.seed);
  let h = island.height * Math.pow(dome, 1.35) * (0.72 + ridge * 0.55);
  if (island.volcano) {
    // A crater bowl at the summit, with a lava-bright rim the renderer tints.
    const crater = Math.exp(-(dist * dist) / (2 * 210 * 210));
    h -= crater * 120;
  }
  // Shallow reef shelf so the shoreline reads turquoise, not a cliff.
  h += 14 * Math.exp(-Math.pow((t - 1.02) * 4.2, 2));
  return h - 16;
}

function runwayFlatten(x, z, height) {
  const along = clamp(z, RUNWAY.zNorth - 260, RUNWAY.zSouth + 260);
  const dist = Math.hypot(x - RUNWAY.x, z - along);
  const blend = 1 - smoothstep(90, 430, dist);
  return height * (1 - blend) + RUNWAY.elevation * blend;
}

export function terrainHeight(x, z) {
  let h = -34 + fbm(x * 0.00045, z * 0.00045) * 10;
  for (const island of ISLANDS) {
    h = Math.max(h, islandHeight(island, x, z));
  }
  return runwayFlatten(x, z, h);
}

export function isOverRunway(x, z, margin = 0) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth + margin &&
    z >= RUNWAY.zNorth - margin &&
    z <= RUNWAY.zSouth + margin
  );
}

export function nearestIslandName(x, z) {
  let best = null;
  let bestDist = Infinity;
  for (const island of ISLANDS) {
    const d = Math.hypot(x - island.x, z - island.z);
    if (d < bestDist) {
      bestDist = d;
      best = island;
    }
  }
  return bestDist < best.radius * 1.5 ? best.name : "Open sea";
}

// Palm and pine cones scattered once, deterministically, on dry slopes.
export const TREES = buildTrees();
function buildTrees() {
  const rand = seededRandom(20261219);
  const trees = [];
  for (const island of ISLANDS) {
    const count = island.volcano ? 90 : 150;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * island.radius * 0.92;
      const x = island.x + Math.cos(angle) * dist;
      const z = island.z + Math.sin(angle) * dist;
      const y = terrainHeight(x, z);
      if (y < 6 || y > 300 || isOverRunway(x, z, 130)) continue;
      trees.push({ x, y, z, size: 13 + rand() * 17, palm: y < 60 && rand() < 0.72, lean: rand() * 0.5 - 0.25 });
    }
  }
  return trees;
}

// Village houses and the hangar beside the strip: warm roofs a pilot can
// spot on final approach.
export const HOUSES = buildHouses();
function buildHouses() {
  const rand = seededRandom(777);
  const houses = [];
  for (let i = 0; i < 42; i++) {
    const x = VILLAGE.x + (rand() - 0.5) * 560;
    const z = VILLAGE.z + (rand() - 0.5) * 420;
    const y = terrainHeight(x, z);
    if (y < 4) continue;
    houses.push({ x, y, z, w: 22 + rand() * 20, d: 18 + rand() * 16, h: 12 + rand() * 10, rot: rand() * 0.8 - 0.4, roof: rand() });
  }
  houses.push({ x: 150, y: RUNWAY.elevation, z: 330, w: 86, d: 64, h: 30, rot: 0, roof: 0.15, hangar: true });
  houses.push({ x: -150, y: RUNWAY.elevation, z: -260, w: 64, d: 48, h: 24, rot: 0, roof: 0.55, hangar: true });
  return houses;
}

// Sailboats drifting the channels; the renderer animates their bobbing.
export const BOATS = [
  { x: 900, z: -900, heading: 0.6, sail: [248, 244, 230] },
  { x: -1300, z: -700, heading: 2.4, sail: [255, 183, 94] },
  { x: 1500, z: 500, heading: -1.1, sail: [248, 244, 230] },
  { x: -600, z: 2100, heading: 1.8, sail: [140, 220, 255] },
  { x: 2500, z: -2600, heading: 0.2, sail: [255, 140, 140] },
];
