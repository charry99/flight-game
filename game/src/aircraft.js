// aircraft.js — the flight model: throttle, pitch, bank, stall, fuel,
// ground roll, takeoff, landing quality and crash detection.
// One clear job: turn pilot inputs + time into aircraft motion and state.

import { AIRCRAFT, RUNWAY } from './config.js';
import { terrainHeightAt, isOnRunway } from './terrain.js';

export const FlightPhase = {
  ON_GROUND: 'on-ground',
  FLYING: 'flying',
  LANDED: 'landed',
  CRASHED: 'crashed',
};

export function createAircraft() {
  return {
    x: 0,
    z: -RUNWAY.halfLength + 40, // parked near the south threshold, facing north
    y: RUNWAY.elevation + AIRCRAFT.gearHeight,
    headingDeg: 0,   // 0 = north
    pitchDeg: 0,
    bankDeg: 0,
    speed: 0,        // m/s along the flight path
    verticalSpeed: 0,
    throttle: 0,
    fuel: AIRCRAFT.fuelCapacity,
    damage: 0,       // 0..100
    phase: FlightPhase.ON_GROUND,
    engineOn: true,
    stalled: false,
    lastTouchdown: null, // { quality: 'smooth'|'firm'|'rough', sinkRate }
    propAngle: 0,
    groundRollDistance: 0,
  };
}

const DEG = Math.PI / 180;

export function headingVector(headingDeg) {
  const h = headingDeg * DEG;
  return { x: Math.sin(h), z: Math.cos(h) };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function approach(current, target, maxDelta) {
  if (current < target) return Math.min(target, current + maxDelta);
  return Math.max(target, current - maxDelta);
}

// How the ground contact went, from sink rate and place.
function judgeTouchdown(plane, sinkRate, onRunway) {
  if (!onRunway) return sinkRate > 2.5 ? 'crash' : 'rough';
  if (sinkRate <= 1.6) return 'smooth';
  if (sinkRate <= 3.2) return 'firm';
  if (sinkRate <= 5.5) return 'rough';
  return 'crash';
}

function applyGroundContact(plane, sinkRate, onRunway, events) {
  const quality = judgeTouchdown(plane, sinkRate, onRunway);
  plane.lastTouchdown = { quality, sinkRate };
  if (quality === 'crash') {
    plane.phase = FlightPhase.CRASHED;
    plane.damage = 100;
    plane.speed = 0;
    events.push({ type: 'crashed', reason: onRunway ? 'hard-landing' : 'terrain' });
    return;
  }
  if (quality === 'rough') plane.damage = clamp(plane.damage + 28, 0, 100);
  if (quality === 'firm') plane.damage = clamp(plane.damage + 7, 0, 100);
  plane.phase = FlightPhase.ON_GROUND;
  plane.pitchDeg = 0;
  plane.bankDeg = 0;
  plane.verticalSpeed = 0;
  events.push({ type: 'touchdown', quality });
  if (plane.damage >= 100) {
    plane.phase = FlightPhase.CRASHED;
    events.push({ type: 'crashed', reason: 'damage' });
  }
}

// Advance the aircraft one physics step. `controls` is
// { pitch: -1..1, roll: -1..1, throttleDelta: -1..1, brake: bool }.
// Returns a list of events (takeoff, touchdown, crashed, stall, ...).
export function stepAircraft(plane, controls, dt, heightmap) {
  const events = [];
  if (plane.phase === FlightPhase.CRASHED) return events;

  // --- throttle & fuel -------------------------------------------------
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.9, 0, 1);
  if (plane.fuel <= 0) {
    plane.fuel = 0;
    plane.engineOn = false;
  }
  const thrust = plane.engineOn ? plane.throttle * AIRCRAFT.maxThrust : 0;
  if (plane.engineOn && plane.throttle > 0) {
    plane.fuel = clamp(plane.fuel - plane.throttle * AIRCRAFT.fuelBurnPerSecond * dt, 0, AIRCRAFT.fuelCapacity);
    if (plane.fuel === 0) events.push({ type: 'fuel-empty' });
  }
  plane.propAngle += (plane.engineOn ? 4 + plane.throttle * 46 : 1.5) * dt;

  const groundHere = terrainHeightAt(heightmap, plane.x, plane.z);
  const heightAboveGround = plane.y - groundHere;

  // --- attitude --------------------------------------------------------
  const wasStalled = plane.stalled;
  // Hysteresis so the stall warning does not flap at the boundary.
  if (plane.phase !== FlightPhase.FLYING) plane.stalled = false;
  else if (wasStalled) plane.stalled = plane.speed < AIRCRAFT.stallSpeed + 4;
  else plane.stalled = plane.speed < AIRCRAFT.stallSpeed;
  if (plane.stalled && !wasStalled) events.push({ type: 'stall-start' });
  if (!plane.stalled && wasStalled) events.push({ type: 'stall-end' });

  let targetPitch = controls.pitch >= 0
    ? controls.pitch * AIRCRAFT.maxPitchUpDeg
    : controls.pitch * AIRCRAFT.maxPitchDownDeg;
  if (plane.stalled) targetPitch = -14; // nose drops in the stall
  if (plane.phase === FlightPhase.ON_GROUND) {
    // On the ground the nose only lifts once we are fast enough to rotate.
    targetPitch = plane.speed >= AIRCRAFT.rotateSpeed ? Math.max(0, targetPitch) : 0;
  }
  plane.pitchDeg = approach(plane.pitchDeg, targetPitch, 55 * dt);

  const targetBank = plane.phase === FlightPhase.FLYING ? controls.roll * AIRCRAFT.maxBankDeg : 0;
  plane.bankDeg = approach(plane.bankDeg, targetBank, 85 * dt);

  // --- heading ---------------------------------------------------------
  if (plane.phase === FlightPhase.FLYING) {
    const turnRate = (AIRCRAFT.gravity * Math.tan(plane.bankDeg * DEG)) / Math.max(plane.speed, 12);
    plane.headingDeg = (plane.headingDeg + turnRate / DEG * dt + 360) % 360;
  } else if (plane.speed > 2) {
    // Ground steering with the bank keys.
    plane.headingDeg = (plane.headingDeg + controls.roll * 26 * dt + 360) % 360;
  }

  // --- speed -----------------------------------------------------------
  const drag = AIRCRAFT.dragCoefficient * plane.speed * plane.speed;
  const gravityAlongPath = plane.phase === FlightPhase.FLYING
    ? AIRCRAFT.gravity * Math.sin(plane.pitchDeg * DEG)
    : 0;
  let accel = thrust - drag - gravityAlongPath;
  if (plane.phase === FlightPhase.ON_GROUND) {
    accel -= 0.55; // rolling friction
    if (controls.brake) accel -= 6;
    if (plane.speed <= 0 && thrust < 0.6) accel = 0;
  }
  plane.speed = clamp(plane.speed + accel * dt, 0, 130);

  // --- vertical motion -------------------------------------------------
  if (plane.phase === FlightPhase.FLYING) {
    let climb = plane.speed * Math.sin(plane.pitchDeg * DEG);
    if (plane.stalled) climb -= (AIRCRAFT.stallSpeed - plane.speed) * 0.55 + 2.5;
    plane.verticalSpeed = climb;
    plane.y += climb * dt;
  } else {
    plane.verticalSpeed = 0;
    plane.y = groundHere + AIRCRAFT.gearHeight;
  }

  // --- horizontal motion ----------------------------------------------
  const dir = headingVector(plane.headingDeg);
  const horizontalSpeed = plane.phase === FlightPhase.FLYING
    ? plane.speed * Math.cos(plane.pitchDeg * DEG)
    : plane.speed;
  plane.x += dir.x * horizontalSpeed * dt;
  plane.z += dir.z * horizontalSpeed * dt;
  if (plane.phase === FlightPhase.ON_GROUND) plane.groundRollDistance += plane.speed * dt;

  // --- liftoff / touchdown --------------------------------------------
  if (plane.phase === FlightPhase.ON_GROUND) {
    if (plane.speed >= AIRCRAFT.rotateSpeed && plane.pitchDeg > 4) {
      plane.phase = FlightPhase.FLYING;
      plane.y += 0.4;
      events.push({ type: 'takeoff' });
    }
  } else if (plane.phase === FlightPhase.FLYING) {
    const newGround = terrainHeightAt(heightmap, plane.x, plane.z);
    if (plane.y <= newGround + AIRCRAFT.gearHeight) {
      plane.y = newGround + AIRCRAFT.gearHeight;
      const sinkRate = Math.max(0, -plane.verticalSpeed);
      applyGroundContact(plane, sinkRate, isOnRunway(plane.x, plane.z), events);
    }
  }

  return events;
}

// Landing roll-out helper: has the plane stopped on the ground?
export function isStoppedOnGround(plane) {
  return plane.phase === FlightPhase.ON_GROUND && plane.speed < 0.4;
}

// Refuel + repair happens on the ground at the strip (handled by mission).
export function serviceAircraft(plane) {
  plane.fuel = AIRCRAFT.fuelCapacity;
  plane.damage = Math.max(0, plane.damage - 40);
  plane.engineOn = true;
}
