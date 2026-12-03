// The Emberline Circuit: one closed loop through a Catmull-Rom spline, sampled densely
// so every car, the renderer and the minimap share the same centreline. A car's place on
// the circuit is its distance `s` along that line; laps are counted from how far `s` has
// unwrapped, never from crossing a single point, so a spin or a shortcut cannot fake one.

import { BOOST_PADS, FIELD, TRACK } from './config.js';

/**
 * The control points, in order around the loop. The start/finish straight runs along the
 * bottom, the hairpin bites into the left edge, and the S-curves wriggle across the top.
 */
const CONTROL_POINTS = [
  { x: 640, y: 612 },
  { x: 900, y: 616 },
  { x: 1092, y: 566 },
  { x: 1164, y: 420 },
  { x: 1120, y: 268 },
  { x: 968, y: 168 },
  { x: 792, y: 176 },
  { x: 700, y: 248 },
  { x: 596, y: 160 },
  { x: 420, y: 148 },
  { x: 252, y: 196 },
  { x: 172, y: 320 },
  { x: 168, y: 452 },
  { x: 268, y: 540 },
  { x: 420, y: 560 },
  { x: 500, y: 606 },
];

/** One Catmull-Rom point between p1 and p2, with p0 before and p3 after. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Wrap an angle to (-PI, PI]. */
export function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle <= -Math.PI) angle += Math.PI * 2;
  return angle;
}

export function createTrack() {
  const count = CONTROL_POINTS.length;
  const raw = [];
  const perSegment = Math.ceil(TRACK.samples / count);
  for (let index = 0; index < count; index += 1) {
    const p0 = CONTROL_POINTS[(index - 1 + count) % count];
    const p1 = CONTROL_POINTS[index];
    const p2 = CONTROL_POINTS[(index + 1) % count];
    const p3 = CONTROL_POINTS[(index + 2) % count];
    for (let step = 0; step < perSegment; step += 1) {
      raw.push(catmullRom(p0, p1, p2, p3, step / perSegment));
    }
  }
  // Resample to exactly TRACK.samples evenly spaced points, with cumulative distance.
  const samples = [];
  let total = 0;
  for (let index = 0; index < raw.length; index += 1) {
    const next = raw[(index + 1) % raw.length];
    total += Math.hypot(next.x - raw[index].x, next.y - raw[index].y);
  }
  const spacing = total / TRACK.samples;
  let cursor = 0;
  let carried = 0;
  let distance = 0;
  for (let index = 0; index < TRACK.samples; index += 1) {
    const target = index * spacing;
    while (carried + Math.hypot(raw[(cursor + 1) % raw.length].x - raw[cursor].x, raw[(cursor + 1) % raw.length].y - raw[cursor].y) < target) {
      carried += Math.hypot(raw[(cursor + 1) % raw.length].x - raw[cursor].x, raw[(cursor + 1) % raw.length].y - raw[cursor].y);
      cursor = (cursor + 1) % raw.length;
    }
    const a = raw[cursor];
    const b = raw[(cursor + 1) % raw.length];
    const segment = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const f = Math.min(1, Math.max(0, (target - carried) / segment));
    samples.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, s: distance });
    distance += spacing;
  }
  const length = distance;
  // Direction and curvature at every sample, from its neighbours.
  for (let index = 0; index < samples.length; index += 1) {
    const prev = samples[(index - 1 + samples.length) % samples.length];
    const next = samples[(index + 1) % samples.length];
    const sample = samples[index];
    sample.angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    sample.curvature = Math.abs(wrapAngle(Math.atan2(next.y - sample.y, next.x - sample.x) - Math.atan2(sample.y - prev.y, sample.x - prev.x)));
  }

  /** The nearest sample to (x, y), searching outward from a hint index. */
  function nearest(x, y, hint) {
    let best = hint;
    let bestDist = Infinity;
    for (let offset = 0; offset < samples.length; offset += 1) {
      const index = (hint + offset) % samples.length;
      const dx = samples[index].x - x;
      const dy = samples[index].y - y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
      // Past the closest point the distance only grows for a while; a full sweep is
      // still cheap at 60 Hz, so keep it exact rather than stopping early.
    }
    return best;
  }

  /**
   * Where (x, y) sits on the circuit: distance along the centreline, sideways offset
   * (positive to the left of travel), and the centreline's own direction there.
   */
  function locate(x, y, hint) {
    const index = nearest(x, y, hint);
    const sample = samples[index];
    const dx = x - sample.x;
    const dy = y - sample.y;
    const leftX = -Math.sin(sample.angle);
    const leftY = Math.cos(sample.angle);
    return { index, s: sample.s, offset: dx * leftX + dy * leftY, angle: sample.angle, dist: Math.sqrt(dx * dx + dy * dy) };
  }

  /** The centreline point `ahead` pixels past distance `s`, with its direction. */
  function pointAt(s, ahead = 0) {
    const wrapped = ((s + ahead) % length + length) % length;
    const index = Math.floor(wrapped / spacing) % samples.length;
    return samples[index];
  }

  /** The sharpest bend in the next `ahead` pixels past `s`, as a turn rate. */
  function curvatureAhead(s, ahead) {
    const from = Math.floor((((s % length) + length) % length) / spacing);
    const steps = Math.max(1, Math.floor(ahead / spacing));
    let worst = 0;
    for (let step = 0; step < steps; step += 1) {
      worst = Math.max(worst, samples[(from + step) % samples.length].curvature);
    }
    return worst;
  }

  /** The grid slot for a car: two cars a row, behind the start line, facing down the straight. */
  function gridSlot(position) {
    const row = Math.floor(position / 2);
    const side = position % 2 === 0 ? -1 : 1;
    const s = length - 46 - row * 42;
    const point = pointAt(s);
    const leftX = -Math.sin(point.angle);
    const leftY = Math.cos(point.angle);
    return {
      x: point.x + leftX * side * 26,
      y: point.y + leftY * side * 26,
      angle: point.angle,
      s,
    };
  }

  return {
    samples,
    length,
    spacing,
    pads: BOOST_PADS.map((pad) => ({ ...pad, point: pointAt(pad.s) })),
    locate,
    pointAt,
    curvatureAhead,
    gridSlot,
  };
}

/** Format a time in seconds as M:SS.mmm. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(3).padStart(6, '0')}`;
}

/** A race gap in seconds, shown as +S.sss. */
export function formatGap(seconds) {
  if (!Number.isFinite(seconds)) return '';
  return `+${seconds.toFixed(3)}`;
}
