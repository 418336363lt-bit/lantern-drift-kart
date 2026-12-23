// Track geometry: a closed Catmull-Rom spline sampled into a ribbon the
// physics, AI, renderer and minimap all share.
import { TRACK_SAMPLES, clamp, angleWrap, hash01 } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(def) {
  const pts = def.points, n = pts.length, samples = [];
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const u = (i / TRACK_SAMPLES) * n, seg = Math.floor(u) % n, t = u - Math.floor(u);
    const [x, y] = catmullRom(pts[(seg - 1 + n) % n], pts[seg], pts[(seg + 1) % n], pts[(seg + 2) % n], t);
    samples.push({ x, y, angle: 0, curve: 0 });
  }
  let length = 0;
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const a = samples[i], b = samples[(i + 1) % TRACK_SAMPLES], prev = samples[(i - 1 + TRACK_SAMPLES) % TRACK_SAMPLES];
    a.angle = Math.atan2(b.y - prev.y, b.x - prev.x);
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const a = samples[(i - 6 + TRACK_SAMPLES) % TRACK_SAMPLES], b = samples[(i + 6) % TRACK_SAMPLES];
    samples[i].curve = Math.abs(angleWrap(b.angle - a.angle));
  }
  const at = (frac) => samples[Math.floor(frac * TRACK_SAMPLES) % TRACK_SAMPLES];
  const shortcut = def.shortcut ? {
    a: at(def.shortcut.from), b: at(def.shortcut.to),
    width: def.shortcut.width, label: def.shortcut.label,
    fromIdx: Math.floor(def.shortcut.from * TRACK_SAMPLES),
    toIdx: Math.floor(def.shortcut.to * TRACK_SAMPLES),
  } : null;
  return { def, samples, length, width: def.width, shortcut, props: buildProps(samples, def.width) };
}

export function sampleAt(track, idx) {
  const n = track.samples.length;
  return track.samples[((Math.round(idx) % n) + n) % n];
}

// Point on the centre line at a fractional sample index, offset sideways.
export function pointAt(track, idx, lateral = 0) {
  const s = sampleAt(track, idx);
  const nx = -Math.sin(s.angle), ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle };
}

// Nearest centre-line sample near a hint index (karts move a few samples/frame).
export function nearestSample(track, x, y, hint) {
  const n = track.samples.length;
  let best = hint, bestD = Infinity;
  for (let d = -46; d <= 46; d++) {
    const i = (((hint + d) % n) + n) % n, s = track.samples[i];
    const dist = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (dist < bestD) { bestD = dist; best = i; }
  }
  const s = track.samples[best];
  const nx = -Math.sin(s.angle), ny = Math.cos(s.angle);
  return { idx: best, dist: Math.sqrt(bestD), lateral: (x - s.x) * nx + (y - s.y) * ny, angle: s.angle };
}

export function distanceToSegment(px, py, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const t = clamp(((px - a.x) * vx + (py - a.y) * vy) / (vx * vx + vy * vy || 1), 0, 1);
  return Math.hypot(px - (a.x + vx * t), py - (a.y + vy * t));
}

// Is this point on asphalt (main ribbon or the shortcut alley)?
export function surfaceAt(track, x, y, near) {
  if (near.dist <= track.width / 2) return 'road';
  const sc = track.shortcut;
  if (sc && distanceToSegment(x, y, sc.a, sc.b) <= sc.width / 2) return 'shortcut';
  return 'offroad';
}

// Deterministic roadside props: stalls, lantern poles, pines, rocks, banners.
function buildProps(samples, width) {
  const props = [], kinds = ['stall', 'lantern', 'pine', 'lantern', 'rock', 'stall', 'pine'];
  for (let i = 0; i < TRACK_SAMPLES; i += 14) {
    const s = samples[i], side = (i / 14) % 2 === 0 ? 1 : -1;
    const off = width / 2 + 52 + hash01(i * 3.1) * 105;
    const nx = -Math.sin(s.angle), ny = Math.cos(s.angle);
    props.push({
      kind: kinds[Math.floor(hash01(i * 7.7) * kinds.length)],
      x: s.x + nx * off * side, y: s.y + ny * off * side,
      angle: s.angle + (side > 0 ? Math.PI : 0),
      scale: 0.85 + hash01(i * 5.3) * 0.5, seed: i,
    });
    if (hash01(i * 9.4) > 0.62) {
      const off2 = width / 2 + 44 + hash01(i * 4.2) * 60;
      props.push({ kind: 'lantern', x: s.x - nx * off2 * side, y: s.y - ny * off2 * side, angle: s.angle, scale: 1, seed: i + 5000 });
    }
  }
  return props;
}
