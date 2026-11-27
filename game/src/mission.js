// mission.js — the sortie: take off, thread every ring in order, come home
// and land on the strip. Owns scoring, guidance text and win/lose judgement.
// One clear job: know what "done" means and how many points it was worth.

import { RING_COURSE, MISSION, RUNWAY } from './config.js';
import { FlightPhase, isStoppedOnGround, serviceAircraft } from './aircraft.js';

export const MissionStage = {
  TAKEOFF: 'takeoff',
  RINGS: 'rings',
  RETURN: 'return',
  COMPLETE: 'complete',
  FAILED: 'failed',
};

export function createMission() {
  return {
    stage: MissionStage.TAKEOFF,
    rings: RING_COURSE.map((ring) => ({ ...ring, passed: false })),
    nextRingIndex: 0,
    score: 0,
    message: 'Throttle up (Shift) and take off north. Rotate at 30 m/s.',
    messageTimer: 0,
    elapsedSeconds: 0,
    landingQuality: null,
    failReason: null,
    servicedAfterLanding: false,
  };
}

export function ringsPassedCount(mission) {
  return mission.rings.filter((r) => r.passed).length;
}

export function nextRing(mission) {
  return mission.rings[mission.nextRingIndex] || null;
}

function setMessage(mission, text, seconds = 5) {
  mission.message = text;
  mission.messageTimer = seconds;
}

// Did the plane just pass through the ring? Distance to centre plus a
// crossing test on the ring plane (rings face the course direction).
function planePassedRing(plane, ring, previousPosition) {
  const dx = plane.x - ring.x;
  const dy = plane.y - ring.y;
  const dz = plane.z - ring.z;
  const distNow = Math.hypot(dx, dy, dz);
  if (distNow > MISSION.ringRadius) return false;
  const distBefore = Math.hypot(
    previousPosition.x - ring.x,
    previousPosition.y - ring.y,
    previousPosition.z - ring.z,
  );
  // Count it when we arrive inside the hoop from outside.
  return distBefore > MISSION.ringRadius * 0.6;
}

function finishMission(mission, plane) {
  mission.stage = MissionStage.COMPLETE;
  const quality = mission.landingQuality || 'firm';
  const landingBonus =
    quality === 'smooth' ? MISSION.smoothLandingBonus
    : quality === 'firm' ? MISSION.firmLandingBonus
    : MISSION.roughLandingBonus;
  mission.score += landingBonus + Math.round(plane.fuel) * MISSION.fuelBonusPerUnit;
  setMessage(mission, 'Mission complete. Nicely flown.', 999);
}

function failMission(mission, reason, text) {
  mission.stage = MissionStage.FAILED;
  mission.failReason = reason;
  setMessage(mission, text, 999);
}

// Advance the mission by one step. `events` come from stepAircraft.
export function stepMission(mission, plane, events, dt, previousPosition) {
  if (mission.stage === MissionStage.COMPLETE || mission.stage === MissionStage.FAILED) return;
  mission.elapsedSeconds += dt;
  if (mission.messageTimer > 0) mission.messageTimer -= dt;

  for (const event of events) {
    if (event.type === 'takeoff' && mission.stage === MissionStage.TAKEOFF) {
      mission.stage = MissionStage.RINGS;
      setMessage(mission, 'Airborne. Fly through the gold ring ahead.');
    }
    if (event.type === 'touchdown') {
      mission.landingQuality = event.quality;
      if (mission.stage === MissionStage.RETURN) {
        setMessage(mission, `${event.quality[0].toUpperCase()}${event.quality.slice(1)} landing. Brake to a stop.`);
      } else if (mission.stage === MissionStage.RINGS) {
        setMessage(mission, 'Down early. Take off again and finish the rings.');
        mission.stage = MissionStage.TAKEOFF;
      }
    }
    if (event.type === 'crashed') {
      failMission(
        mission,
        event.reason,
        event.reason === 'terrain' ? 'You flew into the ground.' : 'The landing was too hard.',
      );
      return;
    }
    if (event.type === 'fuel-empty') {
      setMessage(mission, 'Tanks dry. Glide for the strip.', 7);
    }
    if (event.type === 'stall-start') {
      setMessage(mission, 'STALL — nose down, add power.', 3);
    }
  }

  if (mission.stage === MissionStage.RINGS && plane.phase === FlightPhase.FLYING) {
    const ring = nextRing(mission);
    if (ring && planePassedRing(plane, ring, previousPosition)) {
      ring.passed = true;
      mission.nextRingIndex += 1;
      mission.score += MISSION.ringScore;
      if (mission.nextRingIndex >= mission.rings.length) {
        mission.stage = MissionStage.RETURN;
        setMessage(mission, 'All rings clear. Head home and land on the strip.');
      } else {
        setMessage(mission, `Ring ${mission.nextRingIndex} of ${mission.rings.length}. Next ring marked gold.`);
      }
    }
  }

  // Stopped on the ground: service the plane, and finish if we are home.
  if (isStoppedOnGround(plane)) {
    const onStrip = Math.abs(plane.x) <= RUNWAY.halfWidth + 45 && Math.abs(plane.z) <= RUNWAY.halfLength + 90;
    if (mission.stage === MissionStage.RETURN && onStrip) {
      finishMission(mission, plane);
      return;
    }
    if (onStrip && !mission.servicedAfterLanding && plane.fuel < 99) {
      serviceAircraft(plane);
      mission.servicedAfterLanding = true;
      setMessage(mission, 'Refuelled and patched up. Ready when you are.');
    }
    if (plane.fuel <= 0 && !onStrip) {
      failMission(mission, 'stranded', 'Out of fuel, away from the strip. Stranded.');
    }
  }
  if (plane.phase === FlightPhase.FLYING) mission.servicedAfterLanding = false;
}

// Bearing + distance to the current objective, for the HUD guidance arrow.
export function guidanceToObjective(mission, plane) {
  const target = mission.stage === MissionStage.RINGS ? nextRing(mission) : { x: 0, z: 0, y: 0 };
  if (!target) return null;
  const dx = target.x - plane.x;
  const dz = target.z - plane.z;
  const distance = Math.hypot(dx, dz);
  const bearingDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
  return { distance, bearingDeg: (bearingDeg + 360) % 360, targetY: target.y };
}
