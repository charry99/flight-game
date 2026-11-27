// input.js — keyboard and mouse, translated into pilot controls.
// One clear job: turn raw device state into { pitch, roll, throttleDelta, brake }.

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false, steerEnabled: false };
  const pressedOnce = new Set();

  function onKeyDown(event) {
    const code = event.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      event.preventDefault();
    }
    if (!keys.has(code)) pressedOnce.add(code);
    keys.add(code);
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  }
  function onMouseDown() { mouse.down = true; }
  function onMouseUp() { mouse.down = false; }
  function onWheel(event) {
    event.preventDefault();
    mouse.wheelDelta = (mouse.wheelDelta || 0) - Math.sign(event.deltaY);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function anyKey(...codes) {
    return codes.some((code) => keys.has(code));
  }

  return {
    // Was this key newly pressed since the last call? (for menus)
    wasPressed(code) {
      if (pressedOnce.has(code)) {
        pressedOnce.delete(code);
        return true;
      }
      return false;
    },
    anyPressed() {
      const had = pressedOnce.size > 0;
      pressedOnce.clear();
      return had;
    },
    mouseClicked() {
      if (mouse.down && !mouse.clickLatched) {
        mouse.clickLatched = true;
        return true;
      }
      if (!mouse.down) mouse.clickLatched = false;
      return false;
    },
    // Current pilot controls from keys (and mouse while its button is held).
    readControls() {
      let pitch = 0;
      let roll = 0;
      if (anyKey('KeyW', 'ArrowUp')) pitch += 1;    // pull back = climb
      if (anyKey('KeyS', 'ArrowDown')) pitch -= 1;  // push = descend
      if (anyKey('KeyA', 'ArrowLeft')) roll -= 1;
      if (anyKey('KeyD', 'ArrowRight')) roll += 1;

      let throttleDelta = 0;
      if (anyKey('ShiftLeft', 'ShiftRight', 'Equal')) throttleDelta += 1;
      if (anyKey('ControlLeft', 'ControlRight', 'Minus')) throttleDelta -= 1;
      if (mouse.wheelDelta) {
        throttleDelta += mouse.wheelDelta * 0.6;
        mouse.wheelDelta = 0;
      }

      if (mouse.down) {
        // Hold the mouse button and move: right = bank right, up = climb.
        roll = clamp(roll + mouse.x * 1.4, -1, 1);
        pitch = clamp(pitch - mouse.y * 1.4, -1, 1);
      }
      return {
        pitch: clamp(pitch, -1, 1),
        roll: clamp(roll, -1, 1),
        throttleDelta,
        brake: anyKey('Space', 'KeyB'),
      };
    },
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
