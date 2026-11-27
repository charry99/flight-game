// terrain.js — procedural heightmap: layered value noise hills, a mountain
// ridge to the east, a lake basin to the west, and a flattened runway strip.
// One clear job: answer "how high is the ground at (x, z)?" fast, and say
// what colour that ground is.

import { WORLD, RUNWAY, COLORS } from './config.js';

// Small deterministic PRNG so the world is identical on every load.
function makeSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Value-noise lattice: random heights on a coarse grid, smoothly interpolated.
function makeNoiseLattice(random, cells) {
  const values = new Float32Array((cells + 1) * (cells + 1));
  for (let i = 0; i < values.length; i++) values[i] = random();
  return { values, cells };
}

function sampleLattice(lattice, u, v) {
  const { values, cells } = lattice;
  const x = u * cells;
  const z = v * cells;
  const xi = Math.min(cells - 1, Math.floor(x));
  const zi = Math.min(cells - 1, Math.floor(z));
  const xf = x - xi;
  const zf = z - zi;
  const smooth = (t) => t * t * (3 - 2 * t);
  const sx = smooth(xf);
  const sz = smooth(zf);
  const at = (a, b) => values[b * (cells + 1) + a];
  const top = at(xi, zi) + (at(xi + 1, zi) - at(xi, zi)) * sx;
  const bottom = at(xi, zi + 1) + (at(xi + 1, zi + 1) - at(xi, zi + 1)) * sx;
  return top + (bottom - top) * sz;
}

// Raw (unflattened) terrain height before the runway is carved in.
function rawHeightAt(x, z, octaves) {
  const half = WORLD.size / 2;
  const u = (x + half) / WORLD.size;
  const v = (z + half) / WORLD.size;
  let h = 0;
  let amplitude = 1;
  let total = 0;
  for (const lattice of octaves) {
    h += sampleLattice(lattice, u, v) * amplitude;
    total += amplitude;
    amplitude *= 0.6;
  }
  h = h / total; // 0..1
  // Gentle rolling base, then a big ridge in the east and a basin in the west.
  let height = Math.pow(h, 1.5) * 210 + 8;
  const ridge = Math.max(0, (x - 1400) / 2600);
  height += ridge * ridge * 260 * (0.55 + 0.45 * sampleLattice(octaves[1], u, v));
  const basin = Math.max(0, (-x - 1500) / 2400);
  height -= basin * basin * 130;
  // Keep the middle of the map friendly for takeoffs and landings.
  const distFromCentre = Math.hypot(x, z);
  const centreCalm = Math.min(1, Math.max(0, (distFromCentre - 700) / 1600));
  height *= 0.55 + 0.45 * centreCalm;
  return height;
}

// Blend factor for the runway plateau: 1 on the strip, 0 away from it.
function runwayBlendAt(x, z) {
  const dx = Math.max(0, Math.abs(x) - RUNWAY.halfWidth);
  const dz = Math.max(0, Math.abs(z) - RUNWAY.halfLength);
  const outside = Math.hypot(dx, dz);
  const blendRange = 260;
  if (outside >= blendRange) return 0;
  const t = 1 - outside / blendRange;
  return t * t * (3 - 2 * t);
}

export function buildHeightmap() {
  const random = makeSeededRandom(20261127);
  const octaves = [
    makeNoiseLattice(random, 6),
    makeNoiseLattice(random, 12),
    makeNoiseLattice(random, 24),
    makeNoiseLattice(random, 48),
    makeNoiseLattice(random, 96),
  ];
  const cells = WORLD.heightGridCells;
  const grid = new Float32Array((cells + 1) * (cells + 1));
  const half = WORLD.size / 2;
  for (let gz = 0; gz <= cells; gz++) {
    for (let gx = 0; gx <= cells; gx++) {
      const x = -half + (gx / cells) * WORLD.size;
      const z = -half + (gz / cells) * WORLD.size;
      const raw = rawHeightAt(x, z, octaves);
      const blend = runwayBlendAt(x, z);
      grid[gz * (cells + 1) + gx] = raw * (1 - blend) + RUNWAY.elevation * blend;
    }
  }
  return { grid, cells };
}

export function terrainHeightAt(heightmap, x, z) {
  const { grid, cells } = heightmap;
  const half = WORLD.size / 2;
  const gx = Math.min(cells - 0.001, Math.max(0, ((x + half) / WORLD.size) * cells));
  const gz = Math.min(cells - 0.001, Math.max(0, ((z + half) / WORLD.size) * cells));
  const xi = Math.floor(gx);
  const zi = Math.floor(gz);
  const xf = gx - xi;
  const zf = gz - zi;
  const at = (a, b) => grid[b * (cells + 1) + a];
  const top = at(xi, zi) + (at(xi + 1, zi) - at(xi, zi)) * xf;
  const bottom = at(xi, zi + 1) + (at(xi + 1, zi + 1) - at(xi, zi + 1)) * xf;
  return top + (bottom - top) * zf;
}

export function isOnRunway(x, z) {
  return Math.abs(x) <= RUNWAY.halfWidth && Math.abs(z) <= RUNWAY.halfLength;
}

// Ground colour by height, with a slope hint so cliffs read as rock.
export function terrainColorAt(height, slope) {
  if (height < WORLD.waterLevel) return COLORS.water;
  if (slope > 0.9) return COLORS.rock;
  if (height < 6) return COLORS.sand;
  if (height < 90) return COLORS.grass;
  if (height < 190) return COLORS.forest;
  if (height < 300) return COLORS.rock;
  return COLORS.snow;
}

// Fixed cloud puffs scattered over the world (positions only; render draws them).
export function buildCloudField() {
  const random = makeSeededRandom(777001);
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (random() - 0.5) * WORLD.size * 0.95,
      z: (random() - 0.5) * WORLD.size * 0.95,
      y: 480 + random() * 260,
      radius: 90 + random() * 190,
      puffs: 3 + Math.floor(random() * 4),
      seed: random() * 1000,
    });
  }
  return clouds;
}
