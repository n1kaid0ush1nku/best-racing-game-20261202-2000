// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, countdown, race, paused and results.
//
// ?seed=N fixes the rivals' jitter. ?shot=start|race|drift|finish (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createTrack } from './track.js';
import { createRace, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACE, PHASE_TITLE } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACE, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const raceApi = createRace(track, seed);
const race = raceApi.race;
const renderer = createRenderer(canvas, track);
const audio = createAudio();

/** The one state object the renderer reads: the race plus the player's position and results. */
function viewState() {
  return {
    cars: race.cars,
    player: race.player,
    phase: race.phase,
    wrongWay: race.wrongWay,
    message: race.message,
    position: raceApi.playerPosition(),
    results: raceApi.results(),
  };
}

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '') || null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, raceApi);
  let painted = 0;
  function paint() {
    renderer.draw(viewState(), scene.screen, scene.best, 12);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let time = 0;
  let lastLights = 0;
  let wasBoosting = false;
  let wasDrifting = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.ensure();
    raceApi.startCountdown();
    screen = SCREEN_COUNTDOWN;
    lastLights = 0;
    announce('Lights out in a moment. Three laps of the Emberline Circuit.');
  }

  function finishRace() {
    screen = SCREEN_FINISHED;
    audio.setEngine(0, false);
    audio.setSkid(false);
    audio.fanfare();
    const player = race.player;
    if (player.finished && (best === null || player.finishTime < best)) {
      best = player.finishTime;
      saveBest(best);
    }
    const position = raceApi.playerPosition();
    announce(`Race over. You finished ${position} of ${race.cars.length}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const nowMuted = audio.toggleMute();
      announce(nowMuted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.ensure();
      if (screen === SCREEN_TITLE || screen === SCREEN_FINISHED) startRace();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Racing.');
      }
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_RACE) {
      screen = SCREEN_PAUSED;
      audio.setEngine(0, false);
      audio.setSkid(false);
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = SCREEN_RACE;
      announce('Racing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const drive = screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN ? input.drive() : null;
    const previousPhase = race.phase;
    raceApi.step(drive ?? { throttle: 0, brake: 0, steer: 0, drift: false, boost: false });
    if (race.phase === PHASE_COUNTDOWN && race.lights !== lastLights) {
      lastLights = race.lights;
      audio.beep(false);
    }
    if (previousPhase === PHASE_COUNTDOWN && race.phase === PHASE_RACE) {
      audio.beep(true);
    }
    if (race.phase === PHASE_RACE) {
      const player = race.player;
      const speedFraction = Math.hypot(player.vx, player.vy) / 330;
      audio.setEngine(Math.min(1, speedFraction), true);
      audio.setSkid(player.drifting);
      if (player.boosting && !wasBoosting) audio.boost();
      if (player.drifting && !wasDrifting) announce('Drifting — boost charging.');
      wasBoosting = player.boosting;
      wasDrifting = player.drifting;
    }
    if (race.phase === PHASE_FINISHED && screen !== SCREEN_FINISHED) finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const delta = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += delta;
    last = now;
    time += delta;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const screenForDraw = screen === SCREEN_TITLE ? SCREEN_TITLE
      : screen === SCREEN_COUNTDOWN ? SCREEN_COUNTDOWN
      : screen === SCREEN_PAUSED ? SCREEN_PAUSED
      : race.phase === PHASE_FINISHED ? SCREEN_FINISHED : SCREEN_RACE;
    renderer.draw(viewState(), screenForDraw, best, time);
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RACE) {
      screen = SCREEN_PAUSED;
      audio.setEngine(0, false);
      audio.setSkid(false);
      announce('Paused.');
    }
  });

  announce('Emberline GP. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
