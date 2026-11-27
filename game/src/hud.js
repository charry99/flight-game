// hud.js — cockpit instruments and full-screen panels: compass, airspeed and
// altitude tapes, artificial horizon, throttle/fuel bars, score, guidance,
// title / complete / failed screens.
// One clear job: show the pilot the numbers that matter, lit and readable.

import { COLORS, AIRCRAFT } from './config.js';
import { ringsPassedCount } from './mission.js';

const DEG = Math.PI / 180;

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = COLORS.hudPanel;
  ctx.strokeStyle = 'rgba(125,255,176,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, color = COLORS.hudText, size = 12, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

// --- compass strip across the top --------------------------------------------
function drawCompass(ctx, plane, width) {
  const stripW = Math.min(460, width * 0.5);
  const x0 = (width - stripW) / 2;
  panel(ctx, x0, 10, stripW, 34);
  const pxPerDeg = stripW / 90;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 4, 12, stripW - 8, 30);
  ctx.clip();
  for (let d = -50; d <= 50; d += 5) {
    const heading = ((Math.round(plane.headingDeg / 5) * 5 + d) % 360 + 360) % 360;
    const x = width / 2 + (heading - plane.headingDeg) * pxPerDeg;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[heading];
    if (cardinal) label(ctx, cardinal, x, 27, COLORS.hudGlow, 14, 'center');
    else if (heading % 30 === 0) label(ctx, String(heading / 10).padStart(2, '0'), x, 27, COLORS.hudText, 11, 'center');
    else {
      ctx.fillStyle = 'rgba(232,246,255,0.5)';
      ctx.fillRect(x - 0.5, 32, 1, 6);
    }
  }
  ctx.restore();
  // Current heading readout in the middle.
  ctx.fillStyle = COLORS.hudAmber;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 6, 12);
  ctx.lineTo(width / 2 + 6, 12);
  ctx.lineTo(width / 2, 20);
  ctx.closePath();
  ctx.fill();
  label(ctx, `${String(Math.round(plane.headingDeg)).padStart(3, '0')}°`, width / 2, 52, COLORS.hudAmber, 13, 'center');
}

// --- vertical tape (airspeed / altitude) ---------------------------------------
function drawTape(ctx, x, y, w, h, value, step, format, title, accent) {
  panel(ctx, x, y, w, h);
  label(ctx, title, x + w / 2, y + 13, accent, 10, 'center');
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, y + 22, w - 6, h - 26);
  ctx.clip();
  const pxPerUnit = (h - 40) / (step * 6);
  const base = Math.floor(value / step) * step;
  for (let v = base - step * 3; v <= base + step * 3; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    label(ctx, format(v), x + w / 2, yy, 'rgba(232,246,255,0.75)', 11, 'center');
    ctx.fillStyle = 'rgba(232,246,255,0.4)';
    ctx.fillRect(x + 5, yy - 0.5, 7, 1);
    ctx.fillRect(x + w - 12, yy - 0.5, 7, 1);
  }
  ctx.restore();
  // Current value box.
  ctx.fillStyle = 'rgba(255,180,84,0.16)';
  ctx.strokeStyle = COLORS.hudAmber;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 13, w - 12, 26, 5);
  ctx.fill();
  ctx.stroke();
  label(ctx, format(Math.round(value)), x + w / 2, y + h / 2 + 1, COLORS.hudAmber, 15, 'center');
}

// --- artificial horizon -----------------------------------------------------------
function drawHorizon(ctx, plane, cx, cy, radius) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bankDeg * DEG);
  const pitchPx = plane.pitchDeg * (radius / 30);
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-radius * 1.6, -radius * 1.6 + pitchPx, radius * 3.2, radius * 1.6);
  ctx.fillStyle = '#7a5a35';
  ctx.fillRect(-radius * 1.6, pitchPx, radius * 3.2, radius * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-radius * 1.6, pitchPx - 1, radius * 3.2, 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.5;
  for (const ladderDeg of [-20, -10, 10, 20]) {
    const yy = pitchPx - ladderDeg * (radius / 30);
    const half = ladderDeg % 20 === 0 ? radius * 0.42 : radius * 0.26;
    ctx.beginPath();
    ctx.moveTo(-half, yy);
    ctx.lineTo(half, yy);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol + bezel.
  ctx.strokeStyle = COLORS.hudAmber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.55, cy);
  ctx.lineTo(cx - radius * 0.18, cy);
  ctx.lineTo(cx - radius * 0.10, cy + radius * 0.10);
  ctx.moveTo(cx + radius * 0.55, cy);
  ctx.lineTo(cx + radius * 0.18, cy);
  ctx.lineTo(cx + radius * 0.10, cy + radius * 0.10);
  ctx.stroke();
  ctx.fillStyle = COLORS.hudAmber;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,255,176,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
}

// --- bars (throttle / fuel / damage) ------------------------------------------------
function drawBar(ctx, x, y, w, h, fraction, color, title, valueText) {
  label(ctx, title, x, y - 8, COLORS.hudText, 10, 'left');
  label(ctx, valueText, x + w, y - 8, color, 11, 'right');
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  const filled = Math.max(0, Math.min(1, fraction)) * w;
  if (filled > 2) {
    ctx.beginPath();
    ctx.roundRect(x, y, filled, h, 4);
    ctx.fill();
  }
}

// --- guidance arrow ---------------------------------------------------------------------
function drawGuidance(ctx, plane, guidance, width, height) {
  if (!guidance) return;
  const cx = width / 2;
  const cy = 118;
  const relative = ((guidance.bearingDeg - plane.headingDeg + 540) % 360) - 180;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(relative * DEG);
  ctx.fillStyle = COLORS.hudAmber;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(8, 8);
  ctx.lineTo(0, 3);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const distText = guidance.distance > 1000
    ? `${(guidance.distance / 1000).toFixed(1)} km`
    : `${Math.round(guidance.distance)} m`;
  label(ctx, distText, cx, cy + 26, COLORS.hudAmber, 12, 'center');
}

// --- full HUD ----------------------------------------------------------------------------
export function drawHud(ctx, plane, mission, guidance, altitudeAboveGround) {
  const { width, height } = ctx.canvas;
  drawCompass(ctx, plane, width);

  const tapeY = height / 2 - 120;
  drawTape(ctx, 14, tapeY, 74, 240, plane.speed * 1.944, 10, (v) => String(Math.round(v)), 'KTS', COLORS.hudGlow);
  drawTape(ctx, width - 88, tapeY, 74, 240, Math.max(0, plane.y), 50, (v) => String(Math.round(v)), 'ALT m', COLORS.hudGlow);

  drawHorizon(ctx, plane, width / 2, height - 122, 50);

  // Left-bottom: throttle, fuel, damage.
  const barX = 16;
  const barW = 170;
  let barY = height - 96;
  panel(ctx, 8, height - 118, barW + 16, 108);
  drawBar(ctx, barX, barY, barW, 12, plane.throttle, COLORS.hudGlow, 'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
  barY += 34;
  const fuelColor = plane.fuel < 18 ? '#ff5d5d' : plane.fuel < 40 ? COLORS.hudAmber : COLORS.hudGlow;
  drawBar(ctx, barX, barY, barW, 12, plane.fuel / AIRCRAFT.fuelCapacity, fuelColor, 'FUEL', `${Math.round(plane.fuel)}`);
  barY += 34;
  const damageColor = plane.damage > 60 ? '#ff5d5d' : plane.damage > 25 ? COLORS.hudAmber : COLORS.hudGlow;
  drawBar(ctx, barX, barY, barW, 12, plane.damage / 100, damageColor, 'DAMAGE', `${Math.round(plane.damage)}%`);

  // Right-bottom: mission + vertical speed + AGL.
  const infoW = 190;
  const infoX = width - infoW - 8;
  panel(ctx, infoX, height - 118, infoW, 108);
  label(ctx, `RINGS  ${ringsPassedCount(mission)} / ${mission.rings.length}`, infoX + 12, height - 98, COLORS.hudGlow, 14, 'left');
  label(ctx, `SCORE  ${mission.score}`, infoX + 12, height - 74, COLORS.hudText, 14, 'left');
  const vs = plane.verticalSpeed;
  label(ctx, `V/S  ${vs >= 0 ? '+' : ''}${vs.toFixed(1)} m/s`, infoX + 12, height - 50, vs < -6 ? '#ff5d5d' : COLORS.hudText, 12, 'left');
  label(ctx, `AGL  ${Math.max(0, Math.round(altitudeAboveGround))} m`, infoX + 12, height - 28, COLORS.hudText, 12, 'left');

  drawGuidance(ctx, plane, guidance, width, height);

  // Centre message + warnings.
  if (mission.messageTimer > 0 || mission.stage === 'complete' || mission.stage === 'failed') {
    label(ctx, mission.message, width / 2, 86, COLORS.hudText, 17, 'center');
  }
  if (plane.stalled) {
    label(ctx, 'STALL', width / 2, height / 2 - 60, '#ff5d5d', 26, 'center');
  }
  if (!plane.engineOn && plane.phase === 'flying') {
    label(ctx, 'ENGINE OUT — GLIDE', width / 2, height / 2 - 34, COLORS.hudAmber, 16, 'center');
  }
}

// --- screens ------------------------------------------------------------------------------
function screenBackdrop(ctx, width, height) {
  ctx.fillStyle = 'rgba(6, 14, 24, 0.55)';
  ctx.fillRect(0, 0, width, height);
}

export function drawTitleScreen(ctx, timeSeconds) {
  const { width, height } = ctx.canvas;
  screenBackdrop(ctx, width, height);
  const cx = width / 2;
  label(ctx, 'RING RUNNER SKIES', cx, height * 0.24, '#ffd23f', 52, 'center');
  label(ctx, 'Take off. Thread every gold ring. Come home and land.', cx, height * 0.24 + 46, COLORS.hudText, 18, 'center');

  const lines = [
    ['Shift / Ctrl  (or + / −, mouse wheel)', 'throttle'],
    ['W / S  or  ↑ / ↓', 'pitch — climb / descend'],
    ['A / D  or  ← / →', 'bank and turn (steers on the ground)'],
    ['Hold mouse + move', 'steer with the mouse'],
    ['Space', 'wheel brake'],
  ];
  let y = height * 0.40;
  for (const [keys, what] of lines) {
    label(ctx, keys, cx - 16, y, COLORS.hudGlow, 15, 'right');
    label(ctx, what, cx + 16, y, COLORS.hudText, 15, 'left');
    y += 30;
  }
  label(ctx, 'Mind the stall below 24 m/s. Land gently on the strip — hard arrivals bend the plane.', cx, y + 14, 'rgba(232,246,255,0.8)', 13, 'center');
  if (Math.sin(timeSeconds * 2.6) > -0.3) {
    label(ctx, 'Press Enter or click to fly', cx, height * 0.78, COLORS.hudAmber, 20, 'center');
  }
}

export function drawEndScreen(ctx, mission, plane) {
  const { width, height } = ctx.canvas;
  screenBackdrop(ctx, width, height);
  const cx = width / 2;
  const complete = mission.stage === 'complete';
  label(ctx, complete ? 'MISSION COMPLETE' : 'FLIGHT OVER', cx, height * 0.30, complete ? '#3ddc84' : '#ff5d5d', 42, 'center');
  label(ctx, mission.message, cx, height * 0.30 + 44, COLORS.hudText, 17, 'center');

  const rows = [
    ['Rings', `${ringsPassedCount(mission)} / ${mission.rings.length}`],
    ['Landing', mission.landingQuality ? mission.landingQuality.toUpperCase() : '—'],
    ['Fuel left', `${Math.round(plane.fuel)}`],
    ['Damage', `${Math.round(plane.damage)}%`],
    ['Time', `${Math.floor(mission.elapsedSeconds / 60)}:${String(Math.floor(mission.elapsedSeconds % 60)).padStart(2, '0')}`],
    ['SCORE', `${mission.score}`],
  ];
  let y = height * 0.44;
  for (const [name, value] of rows) {
    label(ctx, name, cx - 14, y, COLORS.hudGlow, 16, 'right');
    label(ctx, value, cx + 14, y, COLORS.hudText, 16, 'left');
    y += 30;
  }
  label(ctx, 'Press R or click to fly again', cx, height * 0.78, COLORS.hudAmber, 18, 'center');
}
