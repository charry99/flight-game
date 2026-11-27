// camera.js — chase camera and world-to-screen projection.
// One clear job: decide where the eye is, and turn 3D points into pixels.

const DEG = Math.PI / 180;

export function createCamera() {
  return {
    x: 0, y: 10, z: -60,
    headingDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
    focalLength: 600, // pixels; set from canvas size each frame
    centerX: 0,
    centerY: 0,
  };
}

// Smoothly trail behind and above the aircraft, looking past it.
export function updateChaseCamera(camera, plane, dt, canvasWidth, canvasHeight) {
  const backDistance = 30;
  const upDistance = 9.5;
  const h = plane.headingDeg * DEG;
  const targetX = plane.x - Math.sin(h) * backDistance;
  const targetZ = plane.z - Math.cos(h) * backDistance;
  const targetY = plane.y + upDistance - plane.pitchDeg * 0.12;

  const stiffness = 1 - Math.pow(0.0015, dt); // frame-rate independent smoothing
  camera.x += (targetX - camera.x) * stiffness;
  camera.z += (targetZ - camera.z) * stiffness;
  camera.y += (targetY - camera.y) * Math.min(1, stiffness * 1.6);

  camera.headingDeg = plane.headingDeg;
  camera.pitchDeg = plane.pitchDeg * 0.55 - 6; // look slightly down at the plane
  camera.rollDeg = plane.bankDeg * 0.55;       // horizon tilts with the bank
  camera.focalLength = canvasHeight * 0.92;
  camera.centerX = canvasWidth / 2;
  camera.centerY = canvasHeight / 2;
}

// Project a world point. Returns { x, y, scale, depth, visible } in pixels.
export function projectPoint(camera, wx, wy, wz) {
  const dx = wx - camera.x;
  const dy = wy - camera.y;
  const dz = wz - camera.z;

  const h = camera.headingDeg * DEG;
  const cosH = Math.cos(h);
  const sinH = Math.sin(h);
  // Rotate into camera space: forward = +z, right = +x after rotation.
  const camX = dx * cosH - dz * sinH;
  const camZ = dx * sinH + dz * cosH;

  const p = camera.pitchDeg * DEG;
  const cosP = Math.cos(p);
  const sinP = Math.sin(p);
  const camY = dy * cosP - camZ * sinP;
  const depth = dy * sinP + camZ * cosP;

  if (depth < 2) return { x: 0, y: 0, scale: 0, depth, visible: false };

  const r = -camera.rollDeg * DEG;
  const cosR = Math.cos(r);
  const sinR = Math.sin(r);
  const rolledX = camX * cosR - camY * sinR;
  const rolledY = camX * sinR + camY * cosR;

  const scale = camera.focalLength / depth;
  return {
    x: camera.centerX + rolledX * scale,
    y: camera.centerY - rolledY * scale,
    scale,
    depth,
    visible: true,
  };
}

// Screen position of the horizon line's centre (for sky/ground split).
export function horizonScreenY(camera) {
  const p = projectPoint(
    camera,
    camera.x + Math.sin(camera.headingDeg * DEG) * 5000,
    camera.y,
    camera.z + Math.cos(camera.headingDeg * DEG) * 5000,
  );
  return p.y;
}
