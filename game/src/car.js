// One racing car: the arcade physics every car shares — engine, steering, grip, drift and
// boost — plus the autopilot that drives the rivals (and the player, in the screenshots).

import { BOOST, CAR, DRIVERS, TRACK } from './config.js';
import { wrapAngle } from './track.js';

/** The inputs a driver gives the car for one step. */
export function emptyInput() {
  return { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
}

export function createCar(driverIndex, track) {
  const driver = DRIVERS[driverIndex];
  const car = {
    driver,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    /** Distance unwrapped along the circuit: lap * length + s, always growing forward. */
    progress: 0,
    /** Nearest centreline sample, kept between steps so the lookup stays local. */
    sampleHint: 0,
    /** Sideways offset from the centreline, in pixels. */
    offset: 0,
    lap: 1,
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    finished: false,
    finishTime: null,
    boost: 0,
    boosting: false,
    drifting: false,
    offTrack: false,
    /** Skid and smoke marks the renderer draws, fading with age. */
    marks: [],
    /** The pad this car is sitting on, so a pad pays once per pass, not once a frame. */
    padId: -1,
  };

  function reset(gridPosition) {
    const slot = track.gridSlot(gridPosition);
    car.x = slot.x;
    car.y = slot.y;
    car.angle = slot.angle;
    car.vx = 0;
    car.vy = 0;
    car.progress = slot.s;
    car.sampleHint = Math.floor(slot.s / track.spacing);
    car.offset = 0;
    car.lap = 1;
    car.lapStart = 0;
    car.lastLap = null;
    car.bestLap = null;
    car.finished = false;
    car.finishTime = null;
    car.boost = 0;
    car.boosting = false;
    car.drifting = false;
    car.offTrack = false;
    car.marks = [];
    car.padId = -1;
  }

  /**
   * One fixed step. Steering turns the nose; the engine pushes along it; grip kills the
   * sideways slide — slowly while drifting, so the tail hangs out and the boost meter
   * charges. The grass drags and caps speed, and the soft wall past the runoff pushes
   * the car back onto the circuit.
   */
  function step(dt, input, raceTime) {
    const forwardX = Math.cos(car.angle);
    const forwardY = Math.sin(car.angle);
    const rightX = -forwardY;
    const rightY = forwardX;
    let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
    let lateralSpeed = car.vx * rightX + car.vy * rightY;

    const wantBoost = input.boost && car.boost > BOOST.minToBoost && forwardSpeed > 80;
    car.boosting = wantBoost;
    if (wantBoost) car.boost = Math.max(0, car.boost - BOOST.drain * dt);

    const topSpeed = car.offTrack ? CAR.grassSpeedCap : wantBoost ? CAR.boostMaxSpeed : CAR.maxSpeed * driver.skill;
    if (input.throttle > 0) {
      forwardSpeed += (CAR.accel + (wantBoost ? CAR.boostAccel : 0)) * input.throttle * dt;
    }
    if (input.brake > 0) {
      forwardSpeed -= CAR.brake * input.brake * dt;
      if (forwardSpeed < -CAR.maxReverse) forwardSpeed = -CAR.maxReverse;
    }
    const drag = CAR.drag + (car.offTrack ? CAR.grassDrag : 0);
    forwardSpeed -= forwardSpeed * drag * dt;
    if (forwardSpeed > topSpeed) forwardSpeed = Math.max(topSpeed, forwardSpeed - CAR.brake * dt);

    car.drifting = input.drift && Math.abs(forwardSpeed) > 90 && Math.abs(input.steer) > 0.25;
    const grip = car.drifting ? CAR.driftGrip : CAR.grip;
    lateralSpeed *= Math.exp(-grip * dt);

    const steerAuthority = Math.max(-1, Math.min(1, forwardSpeed / CAR.steerReference));
    const steerRate = CAR.steerRate * (car.drifting ? CAR.driftSteer : 1);
    car.angle += input.steer * steerRate * steerAuthority * dt;

    const nextForwardX = Math.cos(car.angle);
    const nextForwardY = Math.sin(car.angle);
    const nextRightX = -nextForwardY;
    const nextRightY = nextForwardX;
    car.vx = nextForwardX * forwardSpeed + nextRightX * lateralSpeed;
    car.vy = nextForwardY * forwardSpeed + nextRightY * lateralSpeed;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Where the car sits on the circuit now, and whether it has left the tarmac.
    const location = track.locate(car.x, car.y, car.sampleHint);
    car.sampleHint = location.index;
    car.offset = location.offset;
    const wasOffTrack = car.offTrack;
    car.offTrack = Math.abs(location.offset) > TRACK.halfWidth;
    if (Math.abs(location.offset) > TRACK.halfWidth + TRACK.runoff) {
      const push = Math.abs(location.offset) - (TRACK.halfWidth + TRACK.runoff);
      const leftX = -Math.sin(location.angle);
      const leftY = Math.cos(location.angle);
      const sign = location.offset > 0 ? -1 : 1;
      car.x += leftX * sign * push;
      car.y += leftY * sign * push;
      const intoWall = car.vx * leftX * sign + car.vy * leftY * sign;
      if (intoWall < 0) {
        car.vx -= leftX * sign * intoWall * 1.4;
        car.vy -= leftY * sign * intoWall * 1.4;
      }
    }
    if (car.offTrack && !wasOffTrack) car.marks.push({ kind: 'dust', x: car.x, y: car.y, life: 0.6 });

    // Unwrap the progress: the sample index can only move a little in one step.
    let deltaIndex = location.index - Math.floor(((car.progress % track.length) + track.length) % track.length / track.spacing);
    const half = Math.floor(track.samples.length / 2);
    if (deltaIndex > half) deltaIndex -= track.samples.length;
    if (deltaIndex < -half) deltaIndex += track.samples.length;
    car.progress += deltaIndex * track.spacing;
    // Laps are counted from line crossings: the grid sits behind the line, so the
    // first crossing starts lap 1 instead of ending it — the lap number is the
    // count of crossings so far, never below 1.
    const lap = Math.max(1, Math.floor(car.progress / track.length));
    if (lap !== car.lap && !car.finished) {
      const lapTime = raceTime - car.lapStart;
      car.lastLap = lapTime;
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStart = raceTime;
      car.lap = lap;
    }

    // Drifting hard charges the boost meter; a pad tops it up once per pass.
    const sliding = Math.abs(lateralSpeed) > 35 && Math.abs(forwardSpeed) > 110;
    if (car.drifting && sliding) car.boost = Math.min(1, car.boost + BOOST.driftCharge * dt);
    let onPad = -1;
    for (let index = 0; index < track.pads.length; index += 1) {
      const pad = track.pads[index];
      const along = Math.abs(((location.s - pad.s + track.length * 1.5) % track.length) - track.length * 0.5) < 26;
      const across = Math.abs(location.offset) < TRACK.halfWidth - 6;
      if (along && across) {
        onPad = index;
        if (car.padId !== index) car.boost = Math.min(1, car.boost + pad.charge);
        break;
      }
    }
    car.padId = onPad;

    // Leave a mark where the rear wheels are while drifting or on the grass.
    if (car.drifting || car.offTrack) {
      const rearX = car.x - nextForwardX * CAR.halfLength;
      const rearY = car.y - nextForwardY * CAR.halfLength;
      car.marks.push({ kind: car.drifting ? 'skid' : 'dust', x: rearX, y: rearY, life: car.drifting ? 0.9 : 0.5 });
    }
    for (let index = car.marks.length - 1; index >= 0; index -= 1) {
      car.marks[index].life -= dt;
      if (car.marks[index].life <= 0) car.marks.splice(index, 1);
    }
    if (car.marks.length > 220) car.marks.splice(0, car.marks.length - 220);
  }

  /** Push two overlapping cars apart so the field cannot drive through itself. */
  function separate(other) {
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const dist = Math.hypot(dx, dy) || 1;
    const min = CAR.halfLength * 1.5;
    if (dist >= min) return;
    const push = (min - dist) / 2;
    const nx = dx / dist;
    const ny = dy / dist;
    car.x -= nx * push;
    car.y -= ny * push;
    other.x += nx * push;
    other.y += ny * push;
    const closing = (other.vx - car.vx) * nx + (other.vy - car.vy) * ny;
    if (closing < 0) {
      car.vx += nx * closing * 0.5;
      car.vy += ny * closing * 0.5;
      other.vx -= nx * closing * 0.5;
      other.vy -= ny * closing * 0.5;
    }
  }

  return { car, reset, step, separate };
}

/**
 * The autopilot: chase a point up the racing line, brake for the bend ahead, drift the
 * hairpin, and spend boost on the straights. One skill knob per driver keeps the field
 * close without making the back markers helpless.
 */
export function createAutopilot(track, random, skill) {
  let steerSmooth = 0;
  return {
    drive(car, raceTime, gapToPlayer) {
      const input = emptyInput();
      const speed = Math.hypot(car.vx, car.vy);
      const lookahead = 70 + speed * 0.45;
      const target = track.pointAt(car.progress + lookahead);
      const targetAngle = Math.atan2(target.y - car.y, target.x - car.x);
      const diff = wrapAngle(targetAngle - car.angle);
      const steer = Math.max(-1, Math.min(1, diff * 2.4));
      steerSmooth += (steer - steerSmooth) * 0.35;
      input.steer = steerSmooth;
      // Brake when the bend ahead is sharp enough to punish this speed.
      const bend = track.curvatureAhead(car.progress, 200);
      const cornerSpeed = 230 - bend * 1300;
      const rubberBand = gapToPlayer > 500 ? 1.04 : gapToPlayer < -500 ? 0.97 : 1;
      const targetSpeed = Math.min(230 * skill * rubberBand, Math.max(95, cornerSpeed));
      if (speed < targetSpeed) input.throttle = 1;
      else if (speed > targetSpeed + 40) input.brake = 1;
      input.drift = bend > 0.055 && speed > 115 && Math.abs(diff) > 0.12;
      input.boost = car.boost > 0.55 && bend < 0.02 && speed > 105;
      return input;
    },
  };
}
