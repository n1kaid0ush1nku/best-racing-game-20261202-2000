// The screenshot scenes behind ?shot=start|race|drift|finish. Each one plays the real
// rules forward from the grid (or, for the finish, from the last lap) with the autopilot
// driving the player's car, so the frame is what a real race looks like and the same
// seed always gives the same frame.

import { LAPS, STEP } from './config.js';
import { createAutopilot } from './car.js';
import { SCREEN_FINISHED, SCREEN_RACE, SCREEN_TITLE } from './render.js';

const START_IDLE_SECONDS = 2;
const RACE_SECONDS = 34;
const DRIFT_SECONDS = 3.2;
const FINISH_LIMIT_SECONDS = 120;

/** Drive the player's car with the autopilot for `seconds`, then return the race. */
function autoplay(raceApi, seconds, playerSkill = 1.0) {
  const { race, step } = raceApi;
  const pilot = createAutopilot(raceApi.track, () => 0.5, playerSkill);
  raceApi.startCountdown();
  // Run the countdown out, then race: the pilot drives, the rivals drive themselves.
  const totalSteps = Math.ceil((seconds + 4) / STEP);
  for (let index = 0; index < totalSteps; index += 1) {
    if (race.phase === 'countdown') {
      step(null);
    } else if (race.phase === 'race') {
      step(pilot.drive(race.player, race.raceTime, 0));
    } else {
      break;
    }
  }
  return race;
}

/**
 * Set `raceApi` to the named scene (start, race, drift or finish; any other name is
 * start) and return the screen to draw over it and the best time to show.
 */
export function stageShot(name, raceApi) {
  const { race } = raceApi;
  if (name !== 'race' && name !== 'drift' && name !== 'finish') {
    raceApi.reset();
    for (let index = 0; index < START_IDLE_SECONDS / STEP; index += 1) {
      // The title screen idles over the grid; nothing moves yet.
    }
    return { screen: SCREEN_TITLE, best: null };
  }
  if (name === 'race') {
    raceApi.reset();
    autoplay(raceApi, RACE_SECONDS);
    return { screen: SCREEN_RACE, best: null };
  }
  if (name === 'drift') {
    // Drop the player onto the hairpin entry, mid-pack, already sliding: hold the
    // drift for a few seconds so the shot catches the slide, the smoke and the
    // boost meter charging, all under the real rules.
    raceApi.reset();
    const hairpin = raceApi.track.pointAt(raceApi.track.length * 0.42);
    const player = race.player;
    player.x = hairpin.x;
    player.y = hairpin.y;
    player.angle = hairpin.angle;
    player.vx = Math.cos(hairpin.angle) * 260;
    player.vy = Math.sin(hairpin.angle) * 260;
    // Two full laps already unwrapped, so the lap counter reads lap 2, mid-race.
    player.progress = 2 * raceApi.track.length + hairpin.s;
    player.sampleHint = Math.floor(hairpin.s / raceApi.track.spacing);
    player.lap = 2;
    player.lapStart = 25 - 12;
    player.boost = 0.55;
    race.phase = 'race';
    race.raceTime = 25;
    const pilot = createAutopilot(raceApi.track, () => 0.5, 1.0);
    for (let index = 0; index < DRIFT_SECONDS / STEP; index += 1) {
      const input = pilot.drive(player, race.raceTime, 0);
      input.drift = true;
      raceApi.step(input);
      if (race.phase !== 'race') break;
    }
    return { screen: SCREEN_RACE, best: null };
  }
  // finish: start the last lap just before the line, race it home, and show the results.
  // Every car is placed on its last lap — three laps already unwrapped — the player
  // 420 px from the line, the rivals a little further back so the player leads home.
  raceApi.reset();
  race.raceTime = 39;
  const player = race.player;
  for (let index = 0; index < race.cars.length; index += 1) {
    const car = race.cars[index];
    const s = car.driver.isPlayer
      ? raceApi.track.length - 420
      : raceApi.track.length - 770 - index * 55;
    const point = raceApi.track.pointAt(s);
    const side = index % 2 === 0 ? -1 : 1;
    const leftX = -Math.sin(point.angle);
    const leftY = Math.cos(point.angle);
    car.x = point.x + leftX * side * 24;
    car.y = point.y + leftY * side * 24;
    car.angle = point.angle;
    car.vx = Math.cos(point.angle) * 280;
    car.vy = Math.sin(point.angle) * 280;
    car.progress = 3 * raceApi.track.length + s;
    car.sampleHint = Math.floor(s / raceApi.track.spacing);
    car.lap = LAPS;
    car.lapStart = race.raceTime - 12;
    // The rivals ran two full laps before this one: give them the best laps a real
    // race would have left them, so the results table reads as a finished race.
    if (!car.driver.isPlayer) car.bestLap = 11.4 + index * 0.25;
  }
  race.phase = 'race';
  const pilot = createAutopilot(raceApi.track, () => 0.5, 1.0);
  const limit = Math.ceil(FINISH_LIMIT_SECONDS / STEP);
  for (let index = 0; index < limit; index += 1) {
    raceApi.step(pilot.drive(player, race.raceTime, 0));
    if (race.phase === 'finished') break;
  }
  return { screen: race.phase === 'finished' ? SCREEN_FINISHED : SCREEN_RACE, best: race.player.finishTime };
}
