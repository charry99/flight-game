// render.js — everything the pilot sees outside the cockpit: sky, sun,
// clouds, terrain, runway, rings, the aircraft, its shadow and particles.
// One clear job: paint the world from the camera's point of view.

import { COLORS, RUNWAY, MISSION, WORLD } from './config.js';
import { terrainHeightAt, terrainColorAt } from './terrain.js';
import { projectPoint, horizonScreenY } from './camera.js';

const DEG = Math.PI / 180;

// --- colour helpers -------------------------------------------------------
const shadeCache = new Map();
function shadeColor(hex, factor) {
  const key = hex + '|' + Math.round(factor * 20);
  if (shadeCache.has(key)) return shadeCache.get(key);
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((n & 255) * factor));
  const out = `rgb(${r},${g},${b})`;
  shadeCache.set(key, out);
  return out;
}

// --- sky, sun, clouds ------------------------------------------------------
function drawSky(ctx, camera, width, height) {
  const horizonY = Math.min(height, Math.max(0, horizonScreenY(camera)));
  const gradient = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  gradient.addColorStop(0, COLORS.skyTop);
  gradient.addColorStop(1, COLORS.skyHorizon);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, horizonY + 2);
  // Below-horizon base so terrain gaps never show the page background.
  ctx.fillStyle = COLORS.grass;
  ctx.fillRect(0, horizonY, width, height - horizonY);
}

function drawSun(ctx, camera) {
  // Sun sits in the west-northwest, about 34 degrees up.
  const sunDir = { x: -0.72, y: 0.56, z: 0.41 };
  const p = projectPoint(
    camera,
    camera.x + sunDir.x * 6000,
    camera.y + sunDir.y * 6000,
    camera.z + sunDir.z * 6000,
  );
  if (!p.visible) return;
  const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 130);
  glow.addColorStop(0, 'rgba(255,243,176,0.95)');
  glow.addColorStop(0.25, 'rgba(255,243,176,0.45)');
  glow.addColorStop(1, 'rgba(255,243,176,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - 130, p.y - 130, 260, 260);
  ctx.fillStyle = COLORS.sun;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
  ctx.fill();
}

function drawClouds(ctx, camera, clouds) {
  ctx.fillStyle = COLORS.cloud;
  for (const cloud of clouds) {
    const p = projectPoint(camera, cloud.x, cloud.y, cloud.z);
    if (!p.visible || p.depth > 7000) continue;
    const baseRadius = cloud.radius * p.scale;
    if (baseRadius < 2) continue;
    for (let i = 0; i < cloud.puffs; i++) {
      const offset = Math.sin(cloud.seed + i * 2.3) * baseRadius * 0.55;
      const lift = Math.cos(cloud.seed * 1.7 + i * 1.9) * baseRadius * 0.16;
      const r = baseRadius * (0.55 - i * 0.05);
      ctx.beginPath();
      ctx.ellipse(p.x + offset, p.y + lift, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- terrain ----------------------------------------------------------------
// Fan of quads in camera space, far rows first (painter's algorithm).
function drawTerrain(ctx, camera, heightmap) {
  const heading = camera.headingDeg * DEG;
  const forward = { x: Math.sin(heading), z: Math.cos(heading) };
  const right = { x: Math.cos(heading), z: -Math.sin(heading) };

  const rows = [];
  let depth = 30;
  while (depth < 5200) {
    rows.push(depth);
    depth *= 1.26;
  }
  const columns = 46;

  const cornerCache = new Map();
  function cornerAt(rowIndex, colIndex, rowDepth) {
    const key = rowIndex * 1000 + colIndex;
    if (cornerCache.has(key)) return cornerCache.get(key);
    const halfWidthAtDepth = rowDepth * 1.05 + 50;
    const across = (colIndex / columns - 0.5) * 2 * halfWidthAtDepth;
    const wx = camera.x + forward.x * rowDepth + right.x * across;
    const wz = camera.z + forward.z * rowDepth + right.z * across;
    const wy = terrainHeightAt(heightmap, wx, wz);
    const projected = projectPoint(camera, wx, wy, wz);
    const corner = { wx, wy, wz, projected };
    cornerCache.set(key, corner);
    return corner;
  }

  const screenW = ctx.canvas.width;
  const screenH = ctx.canvas.height;
  for (let r = rows.length - 1; r >= 0; r--) {
    const nearDepth = rows[r];
    const farDepth = r + 1 < rows.length ? rows[r + 1] : nearDepth * 1.3;
    for (let c = 0; c < columns; c++) {
      const a = cornerAt(r, c, nearDepth);
      const b = cornerAt(r, c + 1, nearDepth);
      const d = cornerAt(r + 1, c, farDepth);
      const e = cornerAt(r + 1, c + 1, farDepth);
      const corners = [a, b, d, e];
      if (corners.some((k) => !k.projected.visible || k.projected.depth < 9)) continue;
      // Skip quads that explode off-screen (corner almost on the camera plane).
      if (corners.some((k) => k.projected.x < -screenW || k.projected.x > screenW * 2 ||
                              k.projected.y < -screenH || k.projected.y > screenH * 2)) continue;

      const midHeight = (a.wy + b.wy + d.wy + e.wy) / 4;
      const distAB = Math.max(1, Math.hypot(b.wx - a.wx, b.wz - a.wz));
      const distAD = Math.max(1, Math.hypot(d.wx - a.wx, d.wz - a.wz));
      const slope = Math.abs(b.wy - a.wy) / distAB + Math.abs(d.wy - a.wy) / distAD;
      const baseColor = terrainColorAt(midHeight, slope);
      // Fake sun shading: faces tilted toward the western sun are brighter.
      const sunTilt = (d.wy - a.wy) / distAD;
      const brightness = Math.min(1.16, Math.max(0.66, 0.94 + sunTilt * 0.55));

      ctx.fillStyle = shadeColor(baseColor, brightness);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.projected.x, a.projected.y);
      ctx.lineTo(b.projected.x, b.projected.y);
      ctx.lineTo(e.projected.x, e.projected.y);
      ctx.lineTo(d.projected.x, d.projected.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

// --- runway ------------------------------------------------------------------
function drawRunwayQuad(ctx, camera, x1, z1, x2, z2, color) {
  const y = RUNWAY.elevation + 0.15;
  const corners = [
    projectPoint(camera, x1, y, z1),
    projectPoint(camera, x2, y, z1),
    projectPoint(camera, x2, y, z2),
    projectPoint(camera, x1, y, z2),
  ];
  if (corners.some((c) => !c.visible)) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fill();
}

function drawRunway(ctx, camera, timeSeconds) {
  const w = RUNWAY.halfWidth;
  const l = RUNWAY.halfLength;
  drawRunwayQuad(ctx, camera, -w, -l, w, l, COLORS.runwayAsphalt);
  // Threshold bars at both ends.
  for (const endZ of [-l + 14, l - 14]) {
    for (let i = -2; i <= 2; i++) {
      drawRunwayQuad(ctx, camera, i * 5.4 - 1.6, endZ - 7, i * 5.4 + 1.6, endZ + 7, COLORS.runwayMarking);
    }
  }
  // Centreline dashes.
  for (let z = -l + 40; z < l - 40; z += 44) {
    drawRunwayQuad(ctx, camera, -0.7, z, 0.7, z + 22, COLORS.runwayMarking);
  }
  // Edge lights, gently pulsing so the strip reads from the air.
  const pulse = 0.65 + 0.35 * Math.sin(timeSeconds * 2.4);
  ctx.fillStyle = `rgba(255, 214, 120, ${pulse})`;
  for (let z = -l; z <= l; z += 40) {
    for (const sideX of [-w - 2, w + 2]) {
      const p = projectPoint(camera, sideX, RUNWAY.elevation + 0.6, z);
      if (!p.visible) continue;
      const r = Math.max(1.2, 0.5 * p.scale);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- rings -------------------------------------------------------------------
function drawRing(ctx, camera, ring, state, timeSeconds) {
  const p = projectPoint(camera, ring.x, ring.y, ring.z);
  if (!p.visible) return;
  const radiusPx = MISSION.ringRadius * p.scale;
  if (radiusPx < 3) return;

  const color = state === 'next' ? COLORS.ringNext : state === 'passed' ? COLORS.ringDone : COLORS.ringTodo;
  const pulse = state === 'next' ? 1 + 0.06 * Math.sin(timeSeconds * 4) : 1;

  ctx.save();
  ctx.globalAlpha = state === 'todo' ? 0.7 : 1;
  // Outer glow hoop.
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, radiusPx * 0.16);
  ctx.beginPath();
  ctx.arc(p.x, p.y, radiusPx * pulse, 0, Math.PI * 2);
  ctx.stroke();
  // Inner bright hoop.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1, radiusPx * 0.045);
  ctx.beginPath();
  ctx.arc(p.x, p.y, radiusPx * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (state === 'next') {
    // Light pillar from the ground so the target is findable from far away.
    const ground = projectPoint(camera, ring.x, 0, ring.z);
    if (ground.visible) {
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.35)';
      ctx.lineWidth = Math.max(1.5, radiusPx * 0.05);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + radiusPx);
      ctx.lineTo(ground.x, ground.y);
      ctx.stroke();
    }
  }
}

// --- aircraft ------------------------------------------------------------------
// Drawn from behind-above (chase view): fuselage, swept wings, tail, canopy,
// spinning prop disc. Rotated in screen space by the leftover bank.
function drawAircraft(ctx, camera, plane) {
  const p = projectPoint(camera, plane.x, plane.y, plane.z);
  if (!p.visible) return;
  const unit = Math.max(2.2, p.scale); // pixels per metre at the plane
  const wingspan = 11 * unit;
  const bodyLength = 8.4 * unit;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-plane.bankDeg * DEG * 0.45);
  const pitchShift = plane.pitchDeg * unit * 0.10;
  ctx.translate(0, pitchShift);

  // Main wing (swept, behind the canopy).
  ctx.fillStyle = COLORS.planeWing;
  ctx.beginPath();
  ctx.moveTo(-wingspan / 2, bodyLength * 0.30);
  ctx.lineTo(-wingspan * 0.10, bodyLength * 0.06);
  ctx.lineTo(wingspan * 0.10, bodyLength * 0.06);
  ctx.lineTo(wingspan / 2, bodyLength * 0.30);
  ctx.lineTo(wingspan * 0.42, bodyLength * 0.42);
  ctx.lineTo(-wingspan * 0.42, bodyLength * 0.42);
  ctx.closePath();
  ctx.fill();
  // Wing tips in accent colour.
  ctx.fillStyle = COLORS.planeAccent;
  ctx.fillRect(-wingspan / 2, bodyLength * 0.28, wingspan * 0.07, bodyLength * 0.10);
  ctx.fillRect(wingspan / 2 - wingspan * 0.07, bodyLength * 0.28, wingspan * 0.07, bodyLength * 0.10);

  // Fuselage: nose at top (away from camera), tail toward viewer.
  ctx.fillStyle = COLORS.planeBody;
  ctx.beginPath();
  ctx.moveTo(0, -bodyLength * 0.52);
  ctx.quadraticCurveTo(bodyLength * 0.13, -bodyLength * 0.20, bodyLength * 0.10, bodyLength * 0.28);
  ctx.quadraticCurveTo(bodyLength * 0.07, bodyLength * 0.46, 0, bodyLength * 0.50);
  ctx.quadraticCurveTo(-bodyLength * 0.07, bodyLength * 0.46, -bodyLength * 0.10, bodyLength * 0.28);
  ctx.quadraticCurveTo(-bodyLength * 0.13, -bodyLength * 0.20, 0, -bodyLength * 0.52);
  ctx.fill();

  // Tailplane + fin.
  ctx.fillStyle = COLORS.planeWing;
  ctx.beginPath();
  ctx.moveTo(-wingspan * 0.20, bodyLength * 0.50);
  ctx.lineTo(wingspan * 0.20, bodyLength * 0.50);
  ctx.lineTo(wingspan * 0.16, bodyLength * 0.58);
  ctx.lineTo(-wingspan * 0.16, bodyLength * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.planeAccent;
  ctx.beginPath();
  ctx.moveTo(0, bodyLength * 0.38);
  ctx.lineTo(bodyLength * 0.05, bodyLength * 0.56);
  ctx.lineTo(-bodyLength * 0.05, bodyLength * 0.56);
  ctx.closePath();
  ctx.fill();

  // Canopy bubble.
  ctx.fillStyle = '#bfe9ff';
  ctx.beginPath();
  ctx.ellipse(0, -bodyLength * 0.10, bodyLength * 0.075, bodyLength * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-bodyLength * 0.03, -bodyLength * 0.14, bodyLength * 0.03, bodyLength * 0.06, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Propeller disc + blades at the nose.
  const propRadius = bodyLength * 0.26;
  ctx.fillStyle = 'rgba(30,30,34,0.13)';
  ctx.beginPath();
  ctx.arc(0, -bodyLength * 0.52, propRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,34,0.55)';
  ctx.lineWidth = Math.max(1, unit * 0.22);
  for (let i = 0; i < 3; i++) {
    const a = plane.propAngle + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(0, -bodyLength * 0.52);
    ctx.lineTo(Math.cos(a) * propRadius, -bodyLength * 0.52 + Math.sin(a) * propRadius * 0.32);
    ctx.stroke();
  }

  // Navigation lights: red left, green right, white tail.
  const blink = (Math.sin(plane.propAngle * 0.7) > 0.55) ? 1 : 0.25;
  ctx.fillStyle = `rgba(255,60,60,${blink})`;
  ctx.beginPath(); ctx.arc(-wingspan / 2, bodyLength * 0.33, Math.max(1.4, unit * 0.3), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(60,255,120,${blink})`;
  ctx.beginPath(); ctx.arc(wingspan / 2, bodyLength * 0.33, Math.max(1.4, unit * 0.3), 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}

function drawAircraftShadow(ctx, camera, plane, heightmap) {
  const groundY = terrainHeightAt(heightmap, plane.x, plane.z);
  const p = projectPoint(camera, plane.x, groundY + 0.2, plane.z);
  if (!p.visible) return;
  const heightAbove = Math.max(0, plane.y - groundY);
  const fade = Math.max(0.08, 0.5 - heightAbove / 500);
  const rx = Math.max(2, 5.5 * p.scale * (1 + heightAbove / 220));
  ctx.fillStyle = `rgba(10, 20, 10, ${fade})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, rx * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
}

// --- particles -------------------------------------------------------------------
export function createParticlePool() {
  return { items: [] };
}

export function spawnParticle(pool, particle) {
  if (pool.items.length < 240) pool.items.push({ age: 0, ...particle });
}

export function updateAndDrawParticles(ctx, camera, pool, dt) {
  pool.items = pool.items.filter((pt) => pt.age < pt.life);
  for (const pt of pool.items) {
    pt.age += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    pt.vy += (pt.gravity || 0) * dt;
    const p = projectPoint(camera, pt.x, pt.y, pt.z);
    if (!p.visible) continue;
    const fade = 1 - pt.age / pt.life;
    ctx.globalAlpha = fade * (pt.alpha ?? 0.7);
    ctx.fillStyle = pt.color;
    const r = Math.max(1, pt.size * p.scale * (1 + pt.age * (pt.grow || 0)));
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- the whole scene ---------------------------------------------------------------
export function renderScene(ctx, camera, world, plane, mission, particles, timeSeconds, dt) {
  const { width, height } = ctx.canvas;
  drawSky(ctx, camera, width, height);
  drawSun(ctx, camera);
  drawTerrain(ctx, camera, world.heightmap);
  drawRunway(ctx, camera, timeSeconds);
  for (let i = 0; i < mission.rings.length; i++) {
    const ring = mission.rings[i];
    const state = ring.passed ? 'passed' : i === mission.nextRingIndex ? 'next' : 'todo';
    drawRing(ctx, camera, ring, state, timeSeconds);
  }
  drawAircraftShadow(ctx, camera, plane, world.heightmap);
  drawClouds(ctx, camera, world.clouds);
  drawAircraft(ctx, camera, plane);
  updateAndDrawParticles(ctx, camera, particles, dt);
}
