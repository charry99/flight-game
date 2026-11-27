// config.js — every tunable constant for Ring Runner Skies lives here.
// One clear job: name the numbers the rest of the game reads.

export const WORLD = {
  size: 9000,            // metres, square world centred on the runway
  heightGridCells: 288,  // precomputed heightmap resolution
  waterLevel: 1.5,       // metres; terrain below this renders as water
  maxTerrainHeight: 420, // metres, highest peaks
};

export const RUNWAY = {
  halfLength: 340,  // metres from centre to each threshold
  halfWidth: 16,    // metres from centreline to each edge
  headingDeg: 0,    // runway runs north-south (heading 360/180)
  elevation: 4,     // flattened terrain height at the strip (above the lake)
};

export const AIRCRAFT = {
  maxThrust: 14,        // m/s^2 at full throttle
  dragCoefficient: 0.0028,
  gravity: 9.81,
  stallSpeed: 24,       // m/s; below this the wing stops flying
  rotateSpeed: 30,      // m/s; nose can lift off the runway
  maxBankDeg: 58,
  maxPitchUpDeg: 30,
  maxPitchDownDeg: 26,
  fuelCapacity: 100,    // percent-style units
  fuelBurnPerSecond: 0.38, // at full throttle
  gearHeight: 1.6,      // metres above ground when wheels touch
  cruiseSpeed: 48,      // m/s, what the autopilot aims for
};

export const MISSION = {
  ringRadius: 26,       // metres
  ringScore: 100,
  smoothLandingBonus: 250,
  firmLandingBonus: 120,
  roughLandingBonus: 40,
  fuelBonusPerUnit: 2,
};

// The ring course: a loop out over the hills and back to the strip.
// x east, z north, y altitude above sea level (metres).
export const RING_COURSE = [
  { x: 0,    z: 1500,  y: 220 },
  { x: 1200, z: 2600,  y: 300 },
  { x: 2600, z: 1800,  y: 360 },
  { x: 3000, z: 200,   y: 300 },
  { x: 1800, z: -1400, y: 240 },
  { x: 400,  z: -2200, y: 200 },
];

export const COLORS = {
  skyTop: '#2b6cb0',
  skyHorizon: '#bfe3f5',
  sun: '#fff3b0',
  cloud: 'rgba(255,255,255,0.85)',
  water: '#2e7fb8',
  sand: '#d9c27a',
  grass: '#5da24a',
  forest: '#3c7a3a',
  rock: '#8a7f72',
  snow: '#f4f7fa',
  runwayAsphalt: '#3a3f44',
  runwayMarking: '#f5f5f0',
  ringNext: '#ffd23f',
  ringDone: '#3ddc84',
  ringTodo: 'rgba(255,255,255,0.55)',
  planeBody: '#e8452c',
  planeWing: '#f2f2f2',
  planeAccent: '#1d3557',
  hudPanel: 'rgba(8,18,28,0.72)',
  hudGlow: '#7dffb0',
  hudAmber: '#ffb454',
  hudText: '#e8f6ff',
};

export const DEMO_SCENES = ['takeoff', 'rings', 'bank', 'approach'];
