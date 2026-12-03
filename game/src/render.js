// Drawing only: the race state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The whole circuit fits on screen at once, so the track is readable in a single
// screenshot. Everything is drawn in code — canvas shapes and text — so the game loads
// no image at all.

import { CAR, FIELD, FONT, LAPS, PALETTE, TRACK } from './config.js';
import { formatTime } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

const PANEL = { width: 660, top: 150, line: 32, bottom: 76 };
/** Trees planted outside the circuit, placed once from a fixed table so they never move. */
const TREES = [];
{
  let seed = 987654321;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let index = 0; index < 46; index += 1) {
    TREES.push({ x: 60 + next() * (FIELD.width - 120), y: 50 + next() * (FIELD.height - 100), r: 9 + next() * 10 });
  }
}
/** Mowed stripes across the grass, alternating light and dark. */
const STRIPES = [];
for (let x = 0; x < FIELD.width; x += 160) STRIPES.push(x);

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, track) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const lapLabel = cachedLabel('LAP ');
  const speedLabel = cachedLabel('');
  const positionSuffixes = ['st', 'nd', 'rd', 'th', 'th', 'th'];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  /** The centreline as one path, for stroking the track and the minimap. */
  function traceCentreline(scaleX, scaleY, offsetX, offsetY) {
    context.beginPath();
    for (let index = 0; index <= track.samples.length; index += 1) {
      const sample = track.samples[index % track.samples.length];
      const x = sample.x * scaleX + offsetX;
      const y = sample.y * scaleY + offsetY;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
  }

  function drawGrass(time) {
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mowed stripes, faint enough to stay behind the race.
    context.fillStyle = PALETTE.grassLight;
    for (let index = 0; index < STRIPES.length; index += 1) {
      if (index % 2 === 0) context.fillRect(STRIPES[index], 0, 80, FIELD.height);
    }
    // Trees, kept clear of the tarmac: a dark trunk dot and a lighter canopy.
    for (const tree of TREES) {
      const location = track.locate(tree.x, tree.y, 0);
      if (location.dist < TRACK.halfWidth + 46) continue;
      context.fillStyle = PALETTE.grassDark;
      context.beginPath();
      context.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#3f9a44';
      context.beginPath();
      context.arc(tree.x - tree.r * 0.15, tree.y - tree.r * 0.15, tree.r * 0.72, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawKerbs() {
    // Red-and-white kerbs where the circuit bends hardest: short blocks along both
    // edges, alternating colour, so a corner reads as a corner from across the track.
    for (let index = 0; index < track.samples.length; index += 4) {
      const sample = track.samples[index];
      if (sample.curvature < 0.045) continue;
      const leftX = -Math.sin(sample.angle);
      const leftY = Math.cos(sample.angle);
      const forwardX = Math.cos(sample.angle);
      const forwardY = Math.sin(sample.angle);
      const block = Math.floor(index / 4) % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
      for (const side of [-1, 1]) {
        const cx = sample.x + leftX * side * (TRACK.halfWidth + 4);
        const cy = sample.y + leftY * side * (TRACK.halfWidth + 4);
        context.fillStyle = block;
        context.save();
        context.translate(cx, cy);
        context.rotate(sample.angle);
        context.fillRect(-7, -7, 14, 14);
        context.restore();
      }
    }
  }

  function drawTrack() {
    context.lineJoin = 'round';
    context.lineCap = 'round';
    // White edges first, then the asphalt inside them.
    traceCentreline(1, 1, 0, 0);
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = TRACK.width + 8;
    context.stroke();
    traceCentreline(1, 1, 0, 0);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK.width;
    context.stroke();
    // The dashed centre line down the straights only, so the corners stay clean.
    context.setLineDash([26, 30]);
    context.strokeStyle = 'rgba(232,232,232,0.5)';
    context.lineWidth = 3;
    traceCentreline(1, 1, 0, 0);
    context.stroke();
    context.setLineDash([]);
    drawKerbs();
    drawStartLine();
    drawBoostPads();
  }

  function drawStartLine() {
    const start = track.samples[0];
    const leftX = -Math.sin(start.angle);
    const leftY = Math.cos(start.angle);
    const forwardX = Math.cos(start.angle);
    const forwardY = Math.sin(start.angle);
    const square = 9.7;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 12; col += 1) {
        const across = -TRACK.halfWidth + col * square;
        const along = row * square - square;
        const x = start.x + leftX * across + forwardX * along;
        const y = start.y + leftY * across + forwardY * along;
        context.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f5f5f5';
        context.save();
        context.translate(x, y);
        context.rotate(start.angle);
        context.fillRect(0, 0, square + 0.5, square + 0.5);
        context.restore();
      }
    }
  }

  function drawBoostPads(time) {
    const pulse = 0.55 + 0.3 * Math.sin(time * 5);
    for (const pad of track.pads) {
      const point = pad.point;
      const leftX = -Math.sin(point.angle);
      const leftY = Math.cos(point.angle);
      const forwardX = Math.cos(point.angle);
      const forwardY = Math.sin(point.angle);
      context.save();
      context.globalAlpha = pulse;
      context.fillStyle = PALETTE.pad;
      context.shadowColor = PALETTE.pad;
      context.shadowBlur = 16;
      for (let chevron = -1; chevron <= 1; chevron += 1) {
        const cx = point.x + forwardX * chevron * 12;
        const cy = point.y + forwardY * chevron * 12;
        context.beginPath();
        context.moveTo(cx - leftX * (TRACK.halfWidth - 12), cy - leftY * (TRACK.halfWidth - 12));
        context.lineTo(cx + forwardX * 10, cy + forwardY * 10);
        context.lineTo(cx + leftX * (TRACK.halfWidth - 12), cy + leftY * (TRACK.halfWidth - 12));
        context.lineTo(cx + leftX * (TRACK.halfWidth - 26), cy + leftY * (TRACK.halfWidth - 26));
        context.lineTo(cx, cy);
        context.lineTo(cx - leftX * (TRACK.halfWidth - 26), cy - leftY * (TRACK.halfWidth - 26));
        context.closePath();
        context.fill();
      }
      context.restore();
    }
  }

  function drawMarks(state) {
    for (const car of state.cars) {
      for (const mark of car.marks) {
        context.globalAlpha = Math.max(0, Math.min(1, mark.life)) * 0.8;
        context.fillStyle = mark.kind === 'skid' ? PALETTE.skid : PALETTE.dust;
        context.beginPath();
        context.arc(mark.x, mark.y, mark.kind === 'skid' ? 5 : 8, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  /** One car, drawn top-down: body, nose, rear wing, four wheels and its number. */
  function drawCar(car, time) {
    const speed = Math.hypot(car.vx, car.vy);
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // A white ring under the player's car, so it is findable in a pack at a glance.
    if (car.driver.isPlayer) {
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(0, 0, 26, 0, Math.PI * 2);
      context.stroke();
    }
    // Wheels: four dark blocks that stick out past the body.
    context.fillStyle = '#14161a';
    context.fillRect(-13, -CAR.halfWidth - 3, 9, 6);
    context.fillRect(5, -CAR.halfWidth - 3, 9, 6);
    context.fillRect(-13, CAR.halfWidth - 3, 9, 6);
    context.fillRect(5, CAR.halfWidth - 3, 9, 6);
    // Rear wing.
    context.fillStyle = car.driver.dark;
    context.fillRect(-CAR.halfLength - 2, -CAR.halfWidth - 2, 5, CAR.halfWidth * 2 + 4);
    // Body: a long nose, a narrower waist, a bright cockpit.
    context.shadowColor = car.driver.color;
    context.shadowBlur = car.boosting ? 22 : 10;
    context.fillStyle = car.driver.color;
    context.beginPath();
    context.moveTo(CAR.halfLength + 4, 0);
    context.lineTo(CAR.halfLength - 8, -CAR.halfWidth + 1);
    context.lineTo(-CAR.halfLength + 2, -CAR.halfWidth + 1);
    context.lineTo(-CAR.halfLength + 2, CAR.halfWidth - 1);
    context.lineTo(CAR.halfLength - 8, CAR.halfWidth - 1);
    context.closePath();
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = '#101318';
    context.beginPath();
    context.arc(2, 0, 5.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#eaf6ff';
    context.beginPath();
    context.arc(4, 0, 2.6, 0, Math.PI * 2);
    context.fill();
    // The boost flame: a flickering cone out the back while boosting.
    if (car.boosting) {
      const flame = 14 + 8 * Math.sin(time * 40) + speed * 0.01;
      context.fillStyle = '#ffcf3d';
      context.beginPath();
      context.moveTo(-CAR.halfLength - 2, -5);
      context.lineTo(-CAR.halfLength - 2 - flame, 0);
      context.lineTo(-CAR.halfLength - 2, 5);
      context.closePath();
      context.fill();
    }
    context.restore();
    // The number above the car, upright whatever way it points.
    context.textBaseline = 'alphabetic';
    text(car.driver.number, car.x, car.y - 24, 15, '#ffffff', 'center', '800');
  }

  function drawHud(state, screen, position, time) {
    const player = state.player;
    const speedKmh = Math.round(Math.hypot(player.vx, player.vy) * 0.9);
    context.textBaseline = 'top';
    // Lap, top-left, with the last and best lap beneath it.
    text(lapLabel(`${Math.min(player.lap, LAPS)}/${LAPS}`), 24, 16, 34, PALETTE.text, 'left', '800');
    text(`LAST ${formatTime(player.lastLap)}`, 24, 58, 18, PALETTE.muted, 'left', '700');
    text(`BEST ${formatTime(player.bestLap)}`, 24, 80, 18, PALETTE.muted, 'left', '700');
    // Position, top-centre.
    const suffix = positionSuffixes[Math.min(position - 1, 5)];
    text(`${position}${suffix}`, FIELD.width / 2 - 18, 8, 44, PALETTE.accent, 'right', '800');
    text(`/ ${state.cars.length}`, FIELD.width / 2 + 8, 22, 24, PALETTE.muted, 'left', '700');
    text('POSITION', FIELD.width / 2, 62, 15, PALETTE.muted, 'center', '700');
    // Speed, top-right, with the boost meter beneath it.
    text(speedLabel(speedKmh), FIELD.width - 24, 8, 48, PALETTE.text, 'right', '800');
    text('km/h', FIELD.width - 24, 60, 16, PALETTE.muted, 'right', '700');
    const meterX = FIELD.width - 224;
    const meterY = 88;
    context.fillStyle = 'rgba(16,21,29,0.75)';
    context.fillRect(meterX, meterY, 200, 14);
    context.fillStyle = PALETTE.boost;
    context.fillRect(meterX, meterY, 200 * Math.max(0, Math.min(1, player.boost)), 14);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(meterX, meterY, 200, 14);
    text(player.boosting ? 'BOOSTING' : 'BOOST — hold SPACE to drift, SHIFT to spend', meterX + 200, meterY + 20, 13, player.boosting ? PALETTE.boost : PALETTE.muted, 'right', '700');
    // The wrong-way warning, centre-top, impossible to miss.
    if (state.wrongWay > 1) {
      context.textBaseline = 'alphabetic';
      text('WRONG WAY — TURN AROUND', FIELD.width / 2, 130, 30, PALETTE.danger, 'center', '800');
    }
    // A short-lived message (GO!, FINISH!) in the middle of the screen.
    if (state.message !== null) {
      context.textBaseline = 'alphabetic';
      text(state.message, FIELD.width / 2, FIELD.height / 2 - 120, 64, PALETTE.accent, 'center', '800');
    }
    drawMinimap(state);
    // The controls, small and out of the way at the bottom.
    if (screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN) {
      context.textBaseline = 'alphabetic';
      text('↑/W accelerate · ↓/S brake · ←/→ steer · SPACE drift (charges boost) · SHIFT boost · P pause · M mute', FIELD.width / 2, FIELD.height - 12, 14, PALETTE.muted, 'center');
    }
  }

  function drawMinimap(state) {
    const mapW = 210;
    const mapH = 118;
    const mapX = FIELD.width - mapW - 18;
    const mapY = FIELD.height - mapH - 30;
    const scale = Math.min(mapW / FIELD.width, mapH / FIELD.height);
    const offsetX = mapX + (mapW - FIELD.width * scale) / 2;
    const offsetY = mapY + (mapH - FIELD.height * scale) / 2;
    context.fillStyle = 'rgba(16,21,29,0.72)';
    context.fillRect(mapX - 6, mapY - 6, mapW + 12, mapH + 12);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(mapX - 6, mapY - 6, mapW + 12, mapH + 12);
    traceCentreline(scale, scale, offsetX, offsetY);
    context.strokeStyle = PALETTE.minimapTrack;
    context.lineWidth = 5;
    context.lineJoin = 'round';
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.driver.color;
      context.beginPath();
      context.arc(car.x * scale + offsetX, car.y * scale + offsetY, car.driver.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
      if (car.driver.isPlayer) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 1.5;
        context.stroke();
      }
    }
  }

  function drawCountdownLights(state) {
    if (state.phase !== 'countdown') return;
    const size = 46;
    const gap = 18;
    const total = 3 * size + 2 * gap;
    const startX = (FIELD.width - total) / 2;
    const y = 150;
    for (let light = 0; light < 3; light += 1) {
      const lit = light < state.lights;
      context.fillStyle = 'rgba(16,21,29,0.8)';
      context.beginPath();
      context.arc(startX + light * (size + gap) + size / 2, y + size / 2, size / 2 + 6, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = lit ? '#ff2e2e' : '#4a2020';
      context.shadowColor = lit ? '#ff2e2e' : 'transparent';
      context.shadowBlur = lit ? 24 : 0;
      context.beginPath();
      context.arc(startX + light * (size + gap) + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
    }
    context.textBaseline = 'alphabetic';
    text('LIGHTS OUT IN', FIELD.width / 2, y - 18, 22, PALETTE.text, 'center', '800');
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(5,8,14,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 82, 52, accent || PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 24, PALETTE.accent, 'center', '700');
  }

  const TITLE_LINES = [
    'Six cars, three laps, one twist: drift the corners to charge',
    'your boost, then spend it on the straights. Cyan pads top it up.',
    'Brake early for the hairpin, stay off the grass, and mind the',
    'kerbs — the field stays close for the whole race.',
    'Drive: ↑/W accelerate · ↓/S brake · ←/→ steer',
    'Drift: hold SPACE · Boost: hold SHIFT · Pause: P',
    '',
  ];

  /** Paint one frame: the circuit, the cars, then the HUD or a panel for the screen. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGrass(time);
    drawTrack();
    drawMarks(state);
    // The car in front draws last, so the leader is never hidden in a pack.
    const ordered = [...state.cars].sort((a, b) => b.progress - a.progress);
    for (const car of ordered) drawCar(car, time);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[6] = best === null ? '' : `Best race: ${formatTime(best)}`;
      drawPanel('EMBERLINE GP', TITLE_LINES, 'Press Space or click to race');
      return;
    }
    drawHud(state, screen, state.position, time);
    drawCountdownLights(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The field waits for you.'], 'Press P to resume');
    } else if (screen === SCREEN_FINISHED) {
      drawResults(state, best);
    }
  }

  function drawResults(state, best) {
    const rows = state.results;
    const height = 120 + rows.length * 34 + 84;
    const width = 720;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(5,8,14,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    const playerRow = rows.find((row) => row.isPlayer);
    const title = playerRow && playerRow.position === 1 ? 'YOU WIN — EMBERLINE GP' : `RACE OVER — YOU FINISHED ${playerRow ? playerRow.position : '?'}${positionSuffixes[Math.min((playerRow ? playerRow.position : 1) - 1, 5)]}`;
    text(title, FIELD.width / 2, y + 62, 34, playerRow && playerRow.position === 1 ? PALETTE.accent : PALETTE.text, 'center', '800');
    text('POS   DRIVER          TIME / LAP        GAP        BEST LAP', FIELD.width / 2, y + 108, 16, PALETTE.muted, 'center', '700');
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const rowY = y + 138 + index * 34;
      context.fillStyle = row.isPlayer ? 'rgba(255,176,46,0.14)' : 'transparent';
      context.fillRect(x + 14, rowY - 22, width - 28, 30);
      text(`${row.position}`, x + 48, rowY, 20, row.isPlayer ? PALETTE.accent : PALETTE.text, 'center', '800');
      context.fillStyle = row.color;
      context.fillRect(x + 78, rowY - 16, 14, 14);
      text(row.name, x + 104, rowY, 20, row.isPlayer ? PALETTE.accent : PALETTE.text, 'left', '700');
      text(row.time, x + 330, rowY, 20, PALETTE.text, 'left', '700');
      text(row.gap, x + 470, rowY, 20, PALETTE.muted, 'left');
      text(row.bestLap, x + 590, rowY, 20, PALETTE.text, 'left');
    }
    const promptY = y + height - 30;
    text(best === null ? 'Press Space or click to race again' : `Best race: ${formatTime(best)} — press Space or click to race again`, FIELD.width / 2, promptY, 20, PALETTE.accent, 'center', '700');
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
