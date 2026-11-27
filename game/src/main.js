// main.js — boot, fixed-step game loop, screen state machine, and the wiring
// between input, flight model, mission, renderer and HUD.
// One clear job: run the game.

import { buildHeightmap, buildCloudField, terrainHeightAt } from './terrain.js';
import { createAircraft, stepAircraft, FlightPhase } from './aircraft.js';
import { createMission, stepMission, guidanceToObjective, MissionStage } from './mission.js';
import { createInput } from './input.js';
import { createCamera, updateChaseCamera } from './camera.js';
import { renderScene, createParticlePool, spawnParticle } from './render.js';
import { drawHud, drawTitleScreen, drawEndScreen } from './hud.js';
import { createAutopilot, autopilotControls, poseDemoScene } from './autopilot.js';
import { DEMO_SCENES } from './config.js';

const GameScreen = { TITLE: 'title', FLYING: 'flying', ENDED: 'ended' };

function createGame(canvas) {
  const heightmap = buildHeightmap();
  const game = {
    canvas,
    ctx: canvas.getContext('2d'),
    world: { heightmap, clouds: buildCloudField() },
    plane: createAircraft(),
    mission: createMission(),
    camera: createCamera(),
    input: createInput(canvas),
    particles: createParticlePool(),
    autopilot: createAutopilot(),
    screen: GameScreen.TITLE,
    demoScene: null,
    timeSeconds: 0,
    particleTimer: 0,
  };
  return game;
}

function resetFlight(game) {
  game.plane = createAircraft();
  game.mission = createMission();
  game.particles = createParticlePool();
  game.autopilot = createAutopilot();
  game.camera = createCamera();
}

function spawnFlightParticles(game, dt) {
  const { plane } = game;
  game.particleTimer -= dt;
  if (game.particleTimer > 0) return;
  game.particleTimer = 0.05;
  // Dust kicked up on the ground roll.
  if (plane.phase === FlightPhase.ON_GROUND && plane.speed > 6) {
    spawnParticle(game.particles, {
      x: plane.x, y: plane.y - 1, z: plane.z,
      vx: (Math.random() - 0.5) * 3, vy: 1.5, vz: (Math.random() - 0.5) * 3,
      life: 0.9, size: 1.6, grow: 2.2, color: '#c9b98a', alpha: 0.5, gravity: -1,
    });
  }
  // Smoke trail when the airframe is hurt.
  if (plane.phase === FlightPhase.FLYING && plane.damage > 35) {
    spawnParticle(game.particles, {
      x: plane.x, y: plane.y, z: plane.z,
      vx: 0, vy: 0.6, vz: 0,
      life: 1.4, size: 1.1, grow: 1.6, color: '#555c63', alpha: 0.55, gravity: 0.4,
    });
  }
}

function burstAtRing(game, ring) {
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    spawnParticle(game.particles, {
      x: ring.x, y: ring.y, z: ring.z,
      vx: Math.cos(a) * 9, vy: Math.sin(a) * 9, vz: (Math.random() - 0.5) * 6,
      life: 0.8, size: 0.9, grow: 0.4, color: '#ffd23f', alpha: 0.9, gravity: -2,
    });
  }
}

function stepGame(game, dt) {
  game.timeSeconds += dt;
  const { plane, mission } = game;

  if (game.screen === GameScreen.TITLE) {
    // Attract mode: the autopilot flies the sortie behind the title.
    const controls = autopilotControls(game.autopilot, plane, mission, game.world.heightmap, dt);
    const before = { x: plane.x, y: plane.y, z: plane.z };
    const events = stepAircraft(plane, controls, dt, game.world.heightmap);
    stepMission(mission, plane, events, dt, before);
    if (mission.stage === MissionStage.COMPLETE || mission.stage === MissionStage.FAILED) resetFlight(game);
    if (game.input.wasPressed('Enter') || game.input.wasPressed('Space') || game.input.mouseClicked()) {
      resetFlight(game);
      game.screen = GameScreen.FLYING;
    }
    return;
  }

  if (game.screen === GameScreen.ENDED) {
    if (game.input.wasPressed('KeyR') || game.input.wasPressed('Enter') || game.input.mouseClicked()) {
      resetFlight(game);
      game.screen = GameScreen.FLYING;
    }
    return;
  }

  // FLYING screen: player controls, or autopilot in a demo scene.
  const controls = game.demoScene
    ? autopilotControls(game.autopilot, plane, mission, game.world.heightmap, dt)
    : game.input.readControls();
  const before = { x: plane.x, y: plane.y, z: plane.z };
  const ringsBefore = mission.nextRingIndex;
  const events = stepAircraft(plane, controls, dt, game.world.heightmap);
  stepMission(mission, plane, events, dt, before);
  if (mission.nextRingIndex > ringsBefore) burstAtRing(game, mission.rings[ringsBefore]);
  spawnFlightParticles(game, dt);

  if (mission.stage === MissionStage.COMPLETE || mission.stage === MissionStage.FAILED) {
    game.screen = GameScreen.ENDED;
  }
}

function drawGame(game, dt) {
  const { ctx, canvas, plane, mission } = game;
  updateChaseCamera(game.camera, plane, dt, canvas.width, canvas.height);
  renderScene(ctx, game.camera, game.world, plane, mission, game.particles, game.timeSeconds, dt);

  if (game.screen === GameScreen.TITLE) {
    drawTitleScreen(ctx, game.timeSeconds);
    return;
  }
  const groundBelow = terrainHeightAt(game.world.heightmap, plane.x, plane.z);
  drawHud(ctx, plane, mission, guidanceToObjective(mission, plane), plane.y - groundBelow);
  if (game.screen === GameScreen.ENDED) drawEndScreen(ctx, mission, plane);
}

function fitCanvasToWindow(canvas) {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

function startGame() {
  const canvas = document.getElementById('game-canvas');
  const game = createGame(canvas);
  fitCanvasToWindow(canvas);
  window.addEventListener('resize', () => fitCanvasToWindow(canvas));

  // Demo scenes for screenshots / attract viewing: ?scene=takeoff|rings|bank|approach
  const params = new URLSearchParams(window.location.search);
  const scene = params.get('scene');
  if (scene && DEMO_SCENES.includes(scene)) {
    game.demoScene = scene;
    game.screen = GameScreen.FLYING;
    poseDemoScene(scene, game.plane, game.mission, game.autopilot, game.world.heightmap);
    updateChaseCamera(game.camera, game.plane, 1, canvas.width, canvas.height);
    // Snap the camera right behind the posed aircraft.
    game.camera.x = game.plane.x - Math.sin(game.plane.headingDeg * Math.PI / 180) * 30;
    game.camera.z = game.plane.z - Math.cos(game.plane.headingDeg * Math.PI / 180) * 30;
    game.camera.y = game.plane.y + 9.5;
  }

  // Fixed-step simulation (120 Hz) decoupled from the display refresh.
  const STEP = 1 / 120;
  let accumulator = 0;
  let lastTimestamp = performance.now();
  function frame(now) {
    const elapsed = Math.min(0.25, (now - lastTimestamp) / 1000);
    lastTimestamp = now;
    accumulator += elapsed;
    while (accumulator >= STEP) {
      stepGame(game, STEP);
      accumulator -= STEP;
    }
    drawGame(game, elapsed);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

startGame();
