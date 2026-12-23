// Race simulation: kart physics, drift boost, AI rivals, items, laps, places.
// Pure logic (no DOM) so the autotest can drive a whole race headlessly.
import { LAPS, RACERS, TRACK_SAMPLES, clamp, angleWrap, hash01 } from './config.js';
import { pointAt, nearestSample, surfaceAt, sampleAt } from './track.js';

export const MAX_SPEED = 438;
const BOOST_SPEED = 604;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRace(track, difficulty, seed = 7) {
  const rng = mulberry32(seed);
  const karts = RACERS.map((r, i) => {
    // Two-wide starting grid behind the line, player in 4th slot.
    const slot = [3, 0, 1, 2, 4, 5, 6, 7][i];
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = 56 + row * 80, lateral = col === 0 ? -48 : 48;
    const backSamples = back / (track.length / TRACK_SAMPLES);
    const p = pointAt(track, -backSamples, lateral);
    return {
      ...r, id: i, isPlayer: i === 0, x: p.x, y: p.y, heading: p.angle,
      vx: 0, vy: 0, idx: ((TRACK_SAMPLES - Math.round(backSamples)) % TRACK_SAMPLES),
      prog: -backSamples - col * 0.4, lap: 1, place: slot + 1, finished: false, finishTime: Infinity,
      item: null, boostT: 0, shieldT: 0, spinT: 0, invulnT: 0, padCd: 0,
      driftCharge: 0, drifting: false, driftDir: 0, offroad: false, speed: 0,
      aiOffset: (rng() - 0.5) * 90, aiPhase: rng() * 9, itemTimer: 0,
      bestLap: Infinity, lapStart: 0, wrongWay: false,
    };
  });
  const boxes = [];
  for (const frac of track.def.itemRows)
    for (const lateral of [-56, 0, 56]) {
      const p = pointAt(track, frac * TRACK_SAMPLES, lateral);
      boxes.push({ x: p.x, y: p.y, active: true, respawnT: 0, phase: rng() * 6.28 });
    }
  const pads = track.def.boostPads.map((frac, i) => {
    const p = pointAt(track, frac * TRACK_SAMPLES, i % 2 ? 34 : -34);
    return { x: p.x, y: p.y, angle: p.angle };
  });
  return {
    track, difficulty, rng, karts, boxes, pads,
    projectiles: [], slicks: [], particles: [], events: [],
    time: 0, started: false,
  };
}

export function standings(race) {
  return [...race.karts].sort((a, b) =>
    (a.finished && b.finished) ? a.finishTime - b.finishTime : b.prog - a.prog);
}

function emit(race, type, kart, text) { race.events.push({ type, kart, text }); }

export function spawnParticles(race, x, y, kind, count, color) {
  for (let i = 0; i < count; i++) {
    const a = race.rng() * Math.PI * 2, sp = 24 + race.rng() * 90;
    race.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0, maxLife: 0.45 + race.rng() * 0.65,
      size: kind === 'confetti' ? 9 + race.rng() * 8 : 3 + race.rng() * 7, color, kind,
    });
  }
  if (race.particles.length > 700) race.particles.splice(0, race.particles.length - 700);
}

export function spinKart(race, kart, cause) {
  if (kart.spinT > 0 || kart.invulnT > 0 || kart.finished) return false;
  if (kart.shieldT > 0) {
    emit(race, 'shield-block', kart, kart.isPlayer ? 'Shield blocked it!' : `${kart.name}'s shield blocked it!`);
    spawnParticles(race, kart.x, kart.y, 'spark', 14, '#ffe9a8');
    return false;
  }
  kart.spinT = 1.15; kart.invulnT = 2.4; kart.boostT = 0; kart.driftCharge = 0;
  emit(race, 'spin', kart, kart.isPlayer ? `You spun out (${cause})!` : `${kart.name} spun out!`);
  spawnParticles(race, kart.x, kart.y, 'star', 12, '#ffd23f');
  return true;
}

function rollItem(race, kart) {
  const r = race.rng();
  // Comeback weighting: leaders get defence, trailers get speed and teeth.
  if (kart.place <= 2) return r < 0.42 ? 'shield' : r < 0.78 ? 'slick' : 'chili';
  if (kart.place >= 6) return r < 0.44 ? 'chili' : r < 0.8 ? 'firecracker' : 'shield';
  return r < 0.3 ? 'chili' : r < 0.58 ? 'firecracker' : r < 0.8 ? 'shield' : 'slick';
}

export function useItem(race, kart) {
  if (!kart.item || kart.spinT > 0) return false;
  const item = kart.item; kart.item = null;
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  if (item === 'chili') {
    kart.boostT = Math.max(kart.boostT, 2.3);
    emit(race, 'boost', kart, kart.isPlayer ? '🌶 Chili boost!' : '');
    spawnParticles(race, kart.x - fx * 24, kart.y - fy * 24, 'flame', 22, '#ff7b33');
  } else if (item === 'shield') {
    kart.shieldT = 9;
    emit(race, 'shield', kart, kart.isPlayer ? '🛡 Lantern shield up!' : '');
  } else if (item === 'slick') {
    race.slicks.push({ x: kart.x - fx * 34, y: kart.y - fy * 34, owner: kart.id, age: 0 });
    emit(race, 'slick', kart, kart.isPlayer ? '🫧 Bubble slick dropped!' : '');
  } else if (item === 'firecracker') {
    race.projectiles.push({
      x: kart.x + fx * 34, y: kart.y + fy * 34, heading: kart.heading,
      speed: 660, owner: kart.id, life: 3.2,
    });
    emit(race, 'launch', kart, kart.isPlayer ? '🧨 Firecracker away!' : '');
  }
  return true;
}

function aiInput(race, kart, dt) {
  const track = race.track;
  const look = 20 + kart.speed * 0.055;
  const wander = Math.sin(race.time * 0.35 + kart.aiPhase) * 34;
  let lateral = clamp(kart.aiOffset + wander, -track.width / 2 + 30, track.width / 2 - 30);
  // Steer around bubble slicks just ahead.
  for (const s of race.slicks) {
    const d = Math.hypot(s.x - kart.x, s.y - kart.y);
    if (d < 120) lateral += (kart.y < s.y ? -1 : 1) * 30;
  }
  const target = pointAt(track, kart.idx + look, lateral);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = angleWrap(want - kart.heading);
  const curveAhead = Math.max(
    sampleAt(track, kart.idx + 16).curve, sampleAt(track, kart.idx + 30).curve);
  const player = race.karts[0];
  const gap = clamp((player.prog - kart.prog) / 900, -0.045, 0.05); // gentle rubber-band
  const top = MAX_SPEED * kart.skill * race.difficulty.aiSpeed * (1 + gap);
  const targetSpeed = top * (1 - clamp(curveAhead * 0.34, 0, 0.42)) * (kart.offroad ? 0.55 : 1);
  const throttle = kart.speed < targetSpeed ? 1 : kart.speed > targetSpeed + 46 ? -0.55 : 0.25;
  const drift = Math.abs(diff) > 0.62 && kart.speed > 270 && hash01(kart.id * 31 + Math.floor(race.time / 3)) > 0.35;
  if (kart.item) {
    kart.itemTimer -= dt;
    if (kart.itemTimer <= 0 && race.rng() < race.difficulty.aiItemRate + 0.25) useItem(race, kart);
    else if (kart.itemTimer <= 0) kart.itemTimer = 1.2;
  }
  return { throttle, steer: clamp(diff * 2.1, -1, 1), drift };
}

function updateKart(race, kart, input, dt) {
  const track = race.track;
  kart.boostT = Math.max(0, kart.boostT - dt);
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.invulnT = Math.max(0, kart.invulnT - dt);
  kart.padCd = Math.max(0, kart.padCd - dt);
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  let fSpeed = kart.vx * fx + kart.vy * fy;
  let lSpeed = -kart.vx * fy + kart.vy * fx;
  kart.speed = Math.hypot(kart.vx, kart.vy);

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.heading += dt * 9.5;
    kart.vx *= Math.exp(-2.6 * dt); kart.vy *= Math.exp(-2.6 * dt);
  } else {
    const speedFactor = clamp(Math.abs(fSpeed) / 150, 0, 1) * (fSpeed < -4 ? -1 : 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && fSpeed > 215;
    if (wantDrift && !kart.drifting) { kart.drifting = true; kart.driftDir = Math.sign(input.steer); }
    if (kart.drifting) {
      if (!input.drift || fSpeed < 150) {
        // Release: charged drift becomes a boost — the core skill move.
        if (kart.driftCharge > 0.55) {
          kart.boostT = Math.max(kart.boostT, kart.driftCharge > 1.25 ? 1.5 : 0.85);
          emit(race, 'drift-boost', kart, kart.isPlayer ? (kart.driftCharge > 1.25 ? '🔥 MAX drift boost!' : 'Drift boost!') : '');
          spawnParticles(race, kart.x, kart.y, 'flame', 16, kart.driftCharge > 1.25 ? '#ff5d8f' : '#57c7ff');
        }
        kart.drifting = false; kart.driftCharge = 0;
      } else {
        kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
        if (race.rng() < 0.75)
          race.particles.push({ x: kart.x - fx * 18, y: kart.y - fy * 18, vx: -kart.vx * 0.12, vy: -kart.vy * 0.12, life: 0, maxLife: 0.55, size: 6 + race.rng() * 7, color: kart.driftCharge > 1.25 ? '#ffb3cd' : '#e8ecf5', kind: 'smoke' });
      }
    }
    const turnRate = kart.drifting ? 3.15 : 2.35;
    kart.heading += input.steer * turnRate * speedFactor * dt * (kart.drifting ? 0.82 + Math.abs(input.steer) * 0.35 : 1);
    const nfx = Math.cos(kart.heading), nfy = Math.sin(kart.heading);
    fSpeed = kart.vx * nfx + kart.vy * nfy;
    lSpeed = -kart.vx * nfy + kart.vy * nfx;
    const cap = kart.boostT > 0 ? BOOST_SPEED : MAX_SPEED * (kart.isPlayer ? 1 : kart.skill * race.difficulty.aiSpeed + 0.008);
    if (input.throttle > 0 && fSpeed < cap) fSpeed += (kart.boostT > 0 ? 520 : 315) * input.throttle * dt;
    if (input.throttle < 0) fSpeed += (fSpeed > 12 ? -560 : -210) * -input.throttle * dt;
    fSpeed = Math.max(fSpeed, -128);
    const grip = kart.drifting ? 2.1 : 8.5;
    lSpeed *= Math.exp(-grip * dt);
    const drag = kart.offroad ? 1.15 : 0.16;
    fSpeed *= Math.exp(-drag * dt * (fSpeed > cap ? 3.2 : 1));
    kart.vx = nfx * fSpeed - nfy * lSpeed;
    kart.vy = nfy * fSpeed + nfx * lSpeed;
    if (kart.boostT > 0 && race.rng() < 0.9)
      race.particles.push({ x: kart.x - nfx * 26, y: kart.y - nfy * 26, vx: -nfx * 130, vy: -nfy * 130, life: 0, maxLife: 0.32, size: 7 + race.rng() * 8, color: race.rng() < 0.5 ? '#ffb84d' : '#ff7b33', kind: 'flame' });
  }

  kart.x += kart.vx * dt; kart.y += kart.vy * dt;
  const near = nearestSample(track, kart.x, kart.y, kart.idx);
  let delta = near.idx - kart.idx;
  if (delta > TRACK_SAMPLES / 2) delta -= TRACK_SAMPLES;
  if (delta < -TRACK_SAMPLES / 2) delta += TRACK_SAMPLES;
  // Ignore implausible jumps (shortcut chord still advances in small steps).
  if (Math.abs(delta) < 90) kart.prog += delta;
  kart.idx = near.idx;
  kart.offroad = surfaceAt(track, kart.x, kart.y, near) === 'offroad';
  kart.wrongWay = Math.abs(angleWrap(kart.heading - near.angle)) > 2.05 && kart.speed > 90;

  const newLap = clamp(Math.floor(kart.prog / TRACK_SAMPLES) + 1, 1, LAPS);
  if (newLap > kart.lap && !kart.finished) {
    kart.bestLap = Math.min(kart.bestLap, race.time - kart.lapStart);
    kart.lapStart = race.time; kart.lap = newLap;
    if (kart.isPlayer) emit(race, 'lap', kart, newLap === LAPS ? '🏁 FINAL LAP!' : `Lap ${newLap} / ${LAPS}`);
  }
  if (!kart.finished && kart.prog >= LAPS * TRACK_SAMPLES) {
    kart.finished = true; kart.finishTime = race.time; kart.lap = LAPS;
    kart.bestLap = Math.min(kart.bestLap, race.time - kart.lapStart);
    emit(race, 'finish', kart, kart.isPlayer ? 'FINISH!' : `${kart.name} finished`);
    spawnParticles(race, kart.x, kart.y, 'confetti', 46, kart.color);
  }

  // Boost pads and item boxes.
  if (kart.padCd <= 0) for (const pad of race.pads) {
    if (Math.hypot(pad.x - kart.x, pad.y - kart.y) < 44) {
      kart.boostT = Math.max(kart.boostT, 1.15); kart.padCd = 2;
      emit(race, 'pad', kart, kart.isPlayer ? '⚡ Boost pad!' : '');
      spawnParticles(race, kart.x, kart.y, 'spark', 14, '#57c7ff');
      break;
    }
  }
  if (!kart.item) for (const box of race.boxes) {
    if (box.active && Math.hypot(box.x - kart.x, box.y - kart.y) < 34) {
      box.active = false; box.respawnT = 6;
      kart.item = rollItem(race, kart); kart.itemTimer = 1 + race.rng() * 3;
      emit(race, 'pickup', kart, kart.isPlayer ? `Got ${kart.item}!` : '');
      spawnParticles(race, box.x, box.y, 'spark', 18, '#ffd23f');
      break;
    }
  }
}

export function updateRace(race, dt, playerInput, autopilot = false) {
  race.time += dt;
  for (const kart of race.karts) {
    const input = (kart.isPlayer && !autopilot)
      ? playerInput
      : aiInput(race, kart, dt);
    updateKart(race, kart, kart.finished && kart.isPlayer ? { throttle: 0.4, steer: input.steer, drift: false } : input, dt);
  }
  // Kart-to-kart bumps: push apart, faster kart keeps its line.
  for (let i = 0; i < race.karts.length; i++) for (let j = i + 1; j < race.karts.length; j++) {
    const a = race.karts[i], b = race.karts[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0.01 && d < 40) {
      const push = (40 - d) / 2, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      const rel = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
      if (rel > 60) { a.vx -= ux * rel * 0.32; a.vy -= uy * rel * 0.32; b.vx += ux * rel * 0.32; b.vy += uy * rel * 0.32; }
    }
  }
  for (const box of race.boxes) if (!box.active) {
    box.respawnT -= dt; if (box.respawnT <= 0) box.active = true;
  }
  // Firecrackers home on the nearest rival ahead of their owner.
  race.projectiles = race.projectiles.filter((p) => {
    p.life -= dt;
    const owner = race.karts[p.owner];
    let target = null, best = 130;
    for (const k of race.karts) {
      if (k.id === p.owner || k.finished) continue;
      const ahead = k.prog - owner.prog;
      if (ahead > -6 && ahead < best) { best = ahead; target = k; }
    }
    if (target) {
      const want = Math.atan2(target.y - p.y, target.x - p.x);
      p.heading += clamp(angleWrap(want - p.heading), -2.6 * dt, 2.6 * dt);
    }
    p.x += Math.cos(p.heading) * p.speed * dt;
    p.y += Math.sin(p.heading) * p.speed * dt;
    if (race.rng() < 0.9)
      race.particles.push({ x: p.x, y: p.y, vx: 0, vy: -18, life: 0, maxLife: 0.4, size: 5, color: '#ffd23f', kind: 'spark' });
    for (const k of race.karts) {
      if (k.id !== p.owner && Math.hypot(k.x - p.x, k.y - p.y) < 30) {
        const spun = spinKart(race, k, 'firecracker');
        if (spun && owner.isPlayer) emit(race, 'hit', owner, `🧨 Direct hit on ${k.name}!`);
        spawnParticles(race, p.x, p.y, 'spark', 24, '#ff7b33');
        return false;
      }
    }
    return p.life > 0;
  });
  race.slicks = race.slicks.filter((s) => {
    s.age += dt;
    for (const k of race.karts) {
      if (Math.hypot(k.x - s.x, k.y - s.y) < 27 && !(k.id === s.owner && s.age < 1.6)) {
        if (spinKart(race, k, 'bubble slick')) return false;
        if (k.shieldT > 0) return false;
      }
    }
    return s.age < 15;
  });
  for (const p of race.particles) {
    p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'confetti') { p.vy += 130 * dt; p.vx *= 0.985; }
  }
  race.particles = race.particles.filter((p) => p.life < p.maxLife);
  standings(race).forEach((k, i) => { k.place = i + 1; });
}

export function resetKartToTrack(race, kart) {
  const p = pointAt(race.track, kart.idx, 0);
  kart.x = p.x; kart.y = p.y; kart.heading = p.angle;
  kart.vx = 0; kart.vy = 0; kart.spinT = 0; kart.drifting = false; kart.driftCharge = 0;
}
