// track.js — the Lantern Harbor circuit: a closed spline through hand-placed
// control points, sampled once into a dense centreline. Everything that needs
// "where am I on the lap" (progress, laps, AI steering, off-track slowdown)
// reads from these samples, so the whole game agrees on the track's shape.

export const TRACK_WIDTH = 96; // full width of the drivable ribbon, in pixels
export const TOTAL_LAPS = 3;

// Control points, clockwise from the start straight along the harbour front.
// The loop folds into a hairpin around the pagoda pond (middle points) so the
// lap has a fast waterfront run, a tight infield, and a sweeping top bend.
const CONTROL_POINTS = [
  [230, 572], [480, 602], [770, 602], [1010, 568], [1112, 468],
  [1102, 328], [1012, 212], [862, 150], [702, 172], [622, 262],
  [642, 382], [522, 432], [402, 382], [362, 262], [242, 202],
  [152, 302], [152, 462],
];

// Catmull-Rom through the control points, closed. Returns `count` samples,
// each with position, unit tangent, unit normal and cumulative arc length.
function sampleCentreline(count) {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * n;
    const seg = Math.floor(t) % n;
    const u = t - Math.floor(t);
    const p0 = pts[(seg + n - 1) % n];
    const p1 = pts[seg];
    const p2 = pts[(seg + 1) % n];
    const p3 = pts[(seg + 2) % n];
    const u2 = u * u;
    const u3 = u2 * u;
    const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * u
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
    const y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
    samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, arc: 0 });
  }
  // Tangents from neighbours, normals perpendicular, arc length cumulative.
  let arc = 0;
  for (let i = 0; i < count; i++) {
    const a = samples[(i + count - 1) % count];
    const b = samples[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    samples[i].tx = dx / len;
    samples[i].ty = dy / len;
    samples[i].nx = -samples[i].ty;
    samples[i].ny = samples[i].tx;
    if (i > 0) {
      const prev = samples[i - 1];
      arc += Math.hypot(samples[i].x - prev.x, samples[i].y - prev.y);
    }
    samples[i].arc = arc;
  }
  return samples;
}

export const SAMPLES = sampleCentreline(900);
export const LAP_LENGTH = (() => {
  const last = SAMPLES[SAMPLES.length - 1];
  const first = SAMPLES[0];
  return last.arc + Math.hypot(first.x - last.x, first.y - last.y);
})();

// The start/finish line sits on the harbour-front straight (sample 66 of
// the centreline), with the whole grid behind it on the same straight.
export const START_INDEX = 66;

// Nearest centreline sample to (x, y), searching a window around `hint` so a
// kart can never snap to a parallel part of the circuit. Returns the sample
// index and the signed lateral offset (positive = left of travel direction).
export function locateOnTrack(x, y, hint) {
  const count = SAMPLES.length;
  let best = hint;
  let bestDist = Infinity;
  for (let d = -70; d <= 70; d++) {
    const i = (((hint + d) % count) + count) % count;
    const s = SAMPLES[i];
    const dist = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  const s = SAMPLES[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, lateral, distance: Math.sqrt(bestDist) };
}

// A point on the centreline `ahead` samples past `index`, shifted sideways
// by `lateral` pixels. The AI steers at these; the grid is built from them.
export function pointAhead(index, ahead, lateral) {
  const count = SAMPLES.length;
  const i = (((index + ahead) % count) + count) % count;
  const s = SAMPLES[i];
  return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, angle: Math.atan2(s.ty, s.tx) };
}

// Item boxes: five clusters spread around the lap, three boxes across the
// track each, so a racer chooses a line through them. Positions are sample
// indices; the boxes themselves are live objects in the race state.
export const ITEM_BOX_CLUSTERS = [90, 265, 445, 620, 800];
export function itemBoxPositions() {
  const boxes = [];
  for (const index of ITEM_BOX_CLUSTERS) {
    for (const lateral of [-26, 0, 26]) {
      const p = pointAhead(index, 0, lateral);
      boxes.push({ x: p.x, y: p.y, index, lateral, active: true, respawn: 0 });
    }
  }
  return boxes;
}

// Starting grid: eight slots in two staggered columns behind the line.
// Slot 0 is pole position, closest to the line; the player starts 5th so
// there is a field to chase and a comeback to make.
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const column = slot % 2 === 0 ? -22 : 22;
  const back = 32 + row * 44 + (slot % 2) * 14;
  // Samples are roughly 3.4 px apart; convert the setback to samples.
  const samplesBack = Math.round(back / (LAP_LENGTH / SAMPLES.length));
  const p = pointAhead(START_INDEX, -samplesBack, column);
  return { x: p.x, y: p.y, angle: p.angle, index: (((START_INDEX - samplesBack) % SAMPLES.length) + SAMPLES.length) % SAMPLES.length };
}
