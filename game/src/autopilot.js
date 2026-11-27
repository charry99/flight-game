// autopilot.js — a simple scripted pilot. It flies the whole sortie on its
// own (takeoff, rings, approach, landing) for the attract/demo mode and for
// posing screenshot scenes. One clear job: produce pilot controls from state.

import { AIRCRAFT, RUNWAY } from './config.js';
import { FlightPhase } from './aircraft.js';
import { MissionStage, nextRing } from './mission.js';
import { terrainHeightAt } from './terrain.js';

const DEG = Math.PI / 180;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function angleDifferenceDeg(target, current) {
  return ((target - current + 540) % 360) - 180;
}

// Steer toward a point: returns roll/pitch/throttleDelta controls.
function steerToward(plane, target, targetSpeed, terrainClearance, heightmap) {
  const dx = target.x - plane.x;
  const dz = target.z - plane.z;
  const desiredHeading = (Math.atan2(dx, dz) / DEG + 360) % 360;
  const headingError = angleDifferenceDeg(desiredHeading, plane.headingDeg);
  const roll = clamp(headingError / 38, -1, 1);

  const groundBelow = terrainHeightAt(heightmap, plane.x, plane.z);
  const safeY = Math.max(target.y, groundBelow + terrainClearance);
  const altitudeError = safeY - plane.y;
  const pitch = clamp(altitudeError / 90, -0.75, 0.85);

  const speedError = targetSpeed - plane.speed;
  const throttleDelta = clamp(speedError / 14, -1, 1);
  return { pitch, roll, throttleDelta, brake: false };
}

export function createAutopilot() {
  return { mode: 'mission', holdBankDeg: 0, holdSeconds: 0, onFinal: false };
}

// Controls for one step of autonomous flight.
export function autopilotControls(autopilot, plane, mission, heightmap, dt) {
  // Takeoff roll: full throttle, rotate when fast.
  if (plane.phase === FlightPhase.ON_GROUND && mission.stage === MissionStage.TAKEOFF) {
    return {
      pitch: plane.speed >= AIRCRAFT.rotateSpeed ? 0.55 : 0,
      roll: clamp(-plane.x / 30, -0.6, 0.6),
      throttleDelta: 1,
      brake: false,
    };
  }

  // Screenshot pose: hold a steep banked turn.
  if (autopilot.mode === 'hold-bank') {
    const roll = clamp((autopilot.holdBankDeg - plane.bankDeg) / 30, -1, 1);
    const pitch = clamp((plane.y - 330) / -120, -0.5, 0.5);
    return { pitch, roll, throttleDelta: clamp((AIRCRAFT.cruiseSpeed - plane.speed) / 14, -1, 1), brake: false };
  }

  if (mission.stage === MissionStage.RINGS) {
    const ring = nextRing(mission);
    if (ring) {
      // Aim slightly before the ring so we arrive centred on it.
      return steerToward(plane, ring, AIRCRAFT.cruiseSpeed, 130, heightmap);
    }
  }

  if (mission.stage === MissionStage.RETURN) {
    if (plane.phase === FlightPhase.ON_GROUND) {
      return { pitch: 0, roll: 0, throttleDelta: -1, brake: true };
    }
    // Two-phase return: first reach a gate south of the strip, then final.
    const gate = { x: 0, z: -1400, y: 220 };
    const distToGate = Math.hypot(plane.x - gate.x, plane.z - gate.z);
    if (!autopilot.onFinal && distToGate < 320) autopilot.onFinal = true;
    if (!autopilot.onFinal) {
      return steerToward(plane, gate, AIRCRAFT.cruiseSpeed, 150, heightmap);
    }
    // Final approach: track a glide slope to a touchdown point just past the
    // south threshold, slowing as the strip gets close.
    const touchdownZ = -40;
    const touchHeight = 5.8; // plateau (4) + gear height, where wheels meet
    const glideY = plane.z < touchdownZ
      ? Math.max(touchHeight, touchHeight + (touchdownZ - plane.z) * 0.11)
      : touchHeight;
    const headingError = angleDifferenceDeg(0, plane.headingDeg);
    const targetSpeed = plane.z < -500 ? 42 : 33;
    const controls = {
      pitch: clamp((glideY - plane.y) / 22, -0.7, 0.45),
      roll: clamp(headingError / 38 - plane.x / 160, -0.4, 0.4),
      throttleDelta: clamp((targetSpeed - plane.speed) / 14, -1, 1),
      brake: false,
    };
    if (plane.y < 20) controls.pitch = clamp(controls.pitch, -0.45, 0.3); // flare discipline
    if (plane.y < 15) {
      // Flare: ease the sink rate toward a gentle -1.4 m/s at the wheels.
      controls.pitch += clamp((-1.4 - plane.verticalSpeed) / 26, -0.22, 0.22);
    }
    return controls;
  }

  // Fallback: gentle cruise north.
  return steerToward(plane, { x: plane.x, z: plane.z + 2000, y: 300 }, AIRCRAFT.cruiseSpeed, 150, heightmap);
}

// Place the aircraft into a named demo scene (used by ?scene=… URLs).
export function poseDemoScene(scene, plane, mission, autopilot, heightmap) {
  if (scene === 'takeoff') {
    plane.x = 0;
    plane.z = -RUNWAY.halfLength + 90;
    plane.y = RUNWAY.elevation + AIRCRAFT.gearHeight;
    plane.headingDeg = 0;
    plane.speed = 24;
    plane.throttle = 1;
    plane.phase = FlightPhase.ON_GROUND;
    mission.stage = MissionStage.TAKEOFF;
    autopilot.mode = 'mission';
  } else if (scene === 'rings') {
    // Airborne, closing on ring 1, level at ring altitude.
    plane.x = -40;
    plane.z = 1040;
    plane.y = 228;
    plane.headingDeg = 2;
    plane.speed = AIRCRAFT.cruiseSpeed;
    plane.throttle = 0.62;
    plane.phase = FlightPhase.FLYING;
    mission.stage = MissionStage.RINGS;
    autopilot.mode = 'mission';
  } else if (scene === 'bank') {
    plane.x = 1500;
    plane.z = 1900;
    plane.y = 335;
    plane.headingDeg = 130;
    plane.bankDeg = 46;
    plane.speed = AIRCRAFT.cruiseSpeed + 6;
    plane.throttle = 0.7;
    plane.phase = FlightPhase.FLYING;
    mission.stage = MissionStage.RINGS;
    mission.nextRingIndex = 2;
    mission.rings[0].passed = true;
    mission.rings[1].passed = true;
    mission.score = 200;
    autopilot.mode = 'hold-bank';
    autopilot.holdBankDeg = 46;
  } else if (scene === 'approach') {
    plane.x = 18;
    plane.z = -850;
    plane.y = 80;
    plane.headingDeg = 358;
    plane.pitchDeg = -3;
    plane.speed = 40;
    plane.throttle = 0.32;
    plane.phase = FlightPhase.FLYING;
    mission.stage = MissionStage.RETURN;
    for (const ring of mission.rings) ring.passed = true;
    mission.nextRingIndex = mission.rings.length;
    mission.score = 600;
    autopilot.mode = 'mission';
    autopilot.onFinal = true;
  }
  plane.fuel = Math.max(plane.fuel, 72);
  plane.damage = 0;
  plane.engineOn = true;
}
