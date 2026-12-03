// The race itself: the grid, the countdown lights, the laps, the positions and the
// results. The physics lives in car.js; this file only decides what phase the race is
// in and who stands where.

import { CAR_COUNT, COUNTDOWN, LAPS, STEP } from './config.js';
import { createAutopilot, createCar, emptyInput } from './car.js';
import { createRandom } from './random.js';
import { formatGap, formatTime } from './track.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

export function createRace(track, seed) {
  const random = createRandom(seed);
  const cars = [];
  const pilots = [];
  // The grid is slowest at the back, fastest at the front — except the player, who
  // starts last and has to fight through the field.
  const gridOrder = [1, 2, 3, 4, 5, 0];
  for (let index = 0; index < CAR_COUNT; index += 1) {
    const driverIndex = gridOrder[index];
    cars.push(createCar(driverIndex, track));
    pilots.push(createAutopilot(track, random, cars[index].car.driver.skill));
  }
  const player = cars[CAR_COUNT - 1].car;

  const race = {
    cars: cars.map((entry) => entry.car),
    player,
    phase: PHASE_TITLE,
    countdown: 0,
    lights: 0,
    raceTime: 0,
    /** Seconds the player has spent heading the wrong way; the warning shows past 1. */
    wrongWay: 0,
    /** Race positions, best first, recomputed every step. */
    order: [],
    /** Finished cars in the order they crossed the line. */
    finishOrder: [],
    message: null,
    messageTime: 0,
  };

  function reset() {
    for (let index = 0; index < cars.length; index += 1) {
      cars[index].reset(index);
    }
    race.phase = PHASE_TITLE;
    race.countdown = 0;
    race.lights = 0;
    race.raceTime = 0;
    race.wrongWay = 0;
    race.finishOrder = [];
    race.message = null;
    race.messageTime = 0;
    updateOrder();
  }

  function updateOrder() {
    race.order = [...race.cars].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      return b.progress - a.progress;
    });
  }

  function startCountdown() {
    race.phase = PHASE_COUNTDOWN;
    race.countdown = 0;
    race.lights = 0;
    race.raceTime = 0;
    race.wrongWay = 0;
    for (const car of race.cars) {
      car.lapStart = 0;
      car.lap = 1;
    }
  }

  function showMessage(text) {
    race.message = text;
    race.messageTime = 0;
  }

  /** One fixed step of the race, driven by the player's input. */
  function step(playerInput) {
    if (race.phase === PHASE_TITLE) {
      // The field idles on the grid behind the title panel: engines off, cars still.
      return;
    }
    if (race.phase === PHASE_COUNTDOWN) {
      race.countdown += STEP;
      const lit = Math.min(COUNTDOWN.lights, Math.floor(race.countdown / COUNTDOWN.lightSeconds) + 1);
      if (lit !== race.lights) race.lights = lit;
      if (race.countdown >= COUNTDOWN.lights * COUNTDOWN.lightSeconds + 0.35) {
        race.phase = PHASE_RACE;
        race.raceTime = 0;
        showMessage('GO!');
      }
      return;
    }
    if (race.phase === PHASE_FINISHED) {
      // The cars roll on behind the results panel.
      for (let index = 0; index < cars.length; index += 1) {
        const input = pilots[index].drive(cars[index].car, race.raceTime, 0);
        cars[index].step(STEP, input, race.raceTime);
      }
      separateAll();
      return;
    }

    race.raceTime += STEP;
    if (race.message !== null) {
      race.messageTime += STEP;
      if (race.messageTime > 1.6) race.message = null;
    }
    const playerProgress = player.progress;
    for (let index = 0; index < cars.length; index += 1) {
      const entry = cars[index];
      const input = entry.car.driver.isPlayer
        ? playerInput
        : pilots[index].drive(entry.car, race.raceTime, playerProgress - entry.car.progress);
      entry.step(STEP, input, race.raceTime);
      if (!entry.car.finished && entry.car.lap > LAPS) {
        entry.car.finished = true;
        entry.car.finishTime = race.raceTime;
        race.finishOrder.push(entry.car);
        if (entry.car.driver.isPlayer) {
          showMessage('FINISH!');
        }
      }
    }
    separateAll();
    updateOrder();

    // Wrong way: the player's progress is falling while the car moves forward.
    const forwardSpeed = Math.hypot(player.vx, player.vy);
    if (player.progress < playerProgress - 0.5 && forwardSpeed > 60) {
      race.wrongWay += STEP;
    } else {
      race.wrongWay = 0;
    }
    if (player.finished && race.phase === PHASE_RACE) {
      race.phase = PHASE_FINISHED;
    }
  }

  function separateAll() {
    for (let a = 0; a < cars.length; a += 1) {
      for (let b = a + 1; b < cars.length; b += 1) {
        cars[a].separate(cars[b].car);
      }
    }
  }

  /** The player's position, 1-based, and how many cars are racing. */
  function playerPosition() {
    return race.order.indexOf(player) + 1;
  }

  /** The results table: finished cars by time, the rest by how far they got. */
  function results() {
    return race.order.map((car, index) => ({
      position: index + 1,
      name: car.driver.name,
      color: car.driver.color,
      number: car.driver.number,
      isPlayer: car.driver.isPlayer,
      time: car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, LAPS)}/${LAPS}`,
      gap: index === 0 ? '' : car.finished && race.order[0].finished ? formatGap(car.finishTime - race.order[0].finishTime) : '',
      bestLap: formatTime(car.bestLap),
    }));
  }

  reset();
  return { race, track, reset, startCountdown, step, playerPosition, results, emptyInput };
}
