// Keyboard and pointer input. Held keys give throttle, brake and steering; one-shot
// presses (start, pause) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice. Drift is held (Space),
// boost is held (Shift); the mouse steers nothing — this is a keyboard racer.

import { emptyInput } from './car.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const DRIFT = new Set(['Space']);
const BOOST = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let driftKey = false;
  let boostKey = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (DRIFT.has(event.code)) {
      driftKey = true;
      // Space also confirms on the title and results screens, but only on a fresh press.
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (BOOST.has(event.code)) boostKey = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (DRIFT.has(event.code)) driftKey = false;
    else if (BOOST.has(event.code)) boostKey = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    driftKey = false;
    boostKey = false;
  });
  // Clicking the canvas also confirms, so the mouse can start a race too.
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  /** The driving input for this frame, from the keys held down right now. */
  function drive() {
    const input = emptyInput();
    input.throttle = up ? 1 : 0;
    input.brake = down ? 1 : 0;
    input.steer = (left ? -1 : 0) + (right ? 1 : 0);
    input.drift = driftKey;
    input.boost = boostKey;
    return input;
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  return { drive, takeActions };
}
