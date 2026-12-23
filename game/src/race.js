// Race simulation: kart physics, drift boost, AI rivals, items, laps, places.
// Pure logic (no DOM) so the autotest can drive a whole race headlessly.
import { LAPS, RACERS, TRACK_SAMPLES, CHECKPOINTS, ITEMS, clamp, angleWrap, hash01 } from './config.js';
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

export function statMul(stats) {
  return {
    speed: 0.972 + stats.speed * 0.0056,      // 5 -> 1.000
    accel: 0.90 + stats.accel * 0.02,         // 5 -> 1.000
    handling: 0.93 + stats.handling * 0.014,  // 5 -> 1.000
    drift: 0.82 + stats.drift * 0.036,        // 5 -> 1.000
  };
}

export function createRace(track, difficulty, seed = 7, players = 1, picks = [0, 1]) {
  const rng = mulberry32(seed);
  // Humans get their picked karts first; AI fills the rest, no duplicates.
  const order = [];
  for (let i = 0; i < players; i++) if (!order.includes(picks[i])) order.push(picks[i]);
  for (let i = 0; i < RACERS.length; i++) if (!order.includes(i)) order.push(i);
  const karts = order.map((racerIdx, i) => {
    const r = RACERS[racerIdx];
    // Two-wide starting grid behind the line, player in 4th slot.
    const slot = [3, 0, 1, 2, 4, 5, 6, 7][i];
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = 56 + row * 80, lateral = col === 0 ? -48 : 48;
    const backSamples = back / (track.length / TRACK_SAMPLES);
    const p = pointAt(track, -backSamples, lateral);
    const isPlayer = i < players;
    return {
      ...r, racerIdx, id: i, isPlayer, playerNo: isPlayer ? i + 1 : 0,
      mul: statMul(r.stats), x: p.x, y: p.y, heading: p.angle,
      vx: 0, vy: 0, idx: ((TRACK_SAMPLES - Math.round(backSamples)) % TRACK_SAMPLES),
      prog: -backSamples - col * 0.4, lap: 1, place: slot + 1, finished: false, finishTime: Infinity,
      item: null, boostT: 0, shieldT: 0, spinT: 0, invulnT: 0, padCd: 0,
      driftCharge: 0, drifting: false, driftDir: 0, offroad: false, speed: 0,
      aiOffset: (rng() - 0.5) * 64, aiPhase: rng() * 9, itemTimer: 0,
      bestLap: Infinity, lapStart: 0, wrongWay: false, wrongWayT: 0, penaltyT: 0,
      cpIndex: 0, missedCp: false, markerBig: 0, lastGateIdx: 0, itemPopT: 0, lastItem: null, driftTime: 0,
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
    time: 0, started: false, players,
  };
}

export function standings(race) {
  return [...race.karts].sort((a, b) =>
    (a.finished && b.finished) ? a.finishTime - b.finishTime : b.prog - a.prog);
}

function emit(race, type, kart, text, item) { race.events.push({ type, kart, text, item }); }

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
  spawnParticles(race, kart.x, kart.y, 'star', 16, '#ffd23f');
  spawnParticles(race, kart.x, kart.y, 'ring', 1, '#ff8c66');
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
  const item = kart.item; kart.item = null; kart.lastItem = item; kart.itemPopT = 1.1;
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  if (item === 'chili') {
    kart.boostT = Math.max(kart.boostT, 2.3);
    emit(race, 'boost', kart, kart.isPlayer ? '🌶 CHILI BOOST!' : '', item);
    spawnParticles(race, kart.x - fx * 24, kart.y - fy * 24, 'flame', 42, '#ff7b33');
    spawnParticles(race, kart.x, kart.y, 'ring', 1, '#ff9a3d');
  } else if (item === 'shield') {
    kart.shieldT = 9;
    emit(race, 'shield', kart, kart.isPlayer ? '🛡 LANTERN SHIELD UP!' : '', item);
    spawnParticles(race, kart.x, kart.y, 'ring', 1, '#ffd98a');
    spawnParticles(race, kart.x, kart.y, 'spark', 20, '#ffe9a8');
  } else if (item === 'slick') {
    race.slicks.push({ x: kart.x - fx * 34, y: kart.y - fy * 34, owner: kart.id, age: 0 });
    emit(race, 'slick', kart, kart.isPlayer ? '🫧 BUBBLE SLICK DROPPED!' : '', item);
    spawnParticles(race, kart.x - fx * 34, kart.y - fy * 34, 'splash', 26, '#9adcff');
  } else if (item === 'firecracker') {
    race.projectiles.push({
      x: kart.x + fx * 34, y: kart.y + fy * 34, heading: kart.heading,
      speed: 660, owner: kart.id, life: 3.2,
    });
    emit(race, 'launch', kart, kart.isPlayer ? '🧨 FIRECRACKER AWAY!' : '', item);
    spawnParticles(race, kart.x + fx * 34, kart.y + fy * 34, 'spark', 18, '#ffd23f');
  }
  return true;
}

function aiInput(race, kart, dt) {
  const track = race.track;
  const look = 24 + kart.speed * 0.065;
  const wander = Math.sin(race.time * 0.3 + kart.aiPhase) * 20;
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
  const leader = Math.max(...race.karts.filter((k) => k.isPlayer).map((k) => k.prog));
  const gap = clamp((leader - kart.prog) / 1400, -0.03, 0.038); // mild rubber-band, no teleporting
  const top = MAX_SPEED * kart.mul.speed * kart.skill * race.difficulty.aiSpeed * (1 + gap);
  const targetSpeed = top * (1 - clamp(curveAhead * 0.27, 0, 0.36)) * (kart.offroad ? 0.6 : 1);
  const throttle = kart.speed < targetSpeed ? 1 : kart.speed > targetSpeed + 46 ? -0.55 : 0.25;
  const drift = Math.abs(diff) > 0.55 && kart.speed > 260 && hash01(kart.id * 31 + Math.floor(race.time / 3)) > 0.2;
  if (kart.item) {
    kart.itemTimer -= dt;
    if (kart.itemTimer <= 0 && race.rng() < race.difficulty.aiItemRate + 0.25) useItem(race, kart);
    else if (kart.itemTimer <= 0) kart.itemTimer = 1.2;
  }
  return { throttle, steer: clamp(diff * 2.5, -1, 1), drift };
}

// Ordered checkpoint gates: a lap only counts after passing every gate in
// sequence. Cutting the infield skips a gate -> progress freezes at that
// gate and the kart must go back through it; the legal shortcut alley lies
// between two gates, so it stays a real (risky) gain. Sustained wrong-way
// driving resets the kart to its last gate with a 1 s penalty stop.
export function gateFrac(cpIndex) {
  return cpIndex < CHECKPOINTS.length ? CHECKPOINTS[cpIndex] : 1;
}
function updateCheckpoints(race, kart, near, dt) {
  const track = race.track, N = TRACK_SAMPLES;
  if (kart.finished) return;
  // Wrong-way penalty.
  if (kart.wrongWay) {
    kart.wrongWayT += dt;
    if (kart.wrongWayT >= 3) {
      kart.wrongWayT = 0;
      const p = pointAt(track, kart.lastGateIdx, 0);
      kart.x = p.x; kart.y = p.y; kart.heading = p.angle;
      kart.vx = 0; kart.vy = 0; kart.spinT = 0; kart.drifting = false; kart.driftCharge = 0;
      kart.idx = ((Math.round(kart.lastGateIdx) % N) + N) % N;
      kart.penaltyT = 1;
      emit(race, 'penalty', kart, kart.isPlayer ? '⛔ Wrong way! Reset + 1s penalty' : '');
      spawnParticles(race, kart.x, kart.y, 'ring', 1, '#ff5d4d');
      return;
    }
  } else kart.wrongWayT = Math.max(0, kart.wrongWayT - dt * 2);

  const gateIdx = gateFrac(kart.cpIndex) * N;
  const gate = sampleAt(track, gateIdx);
  const gateDist = Math.hypot(kart.x - gate.x, kart.y - gate.y);
  if (gateDist < track.width * 0.85) {
    kart.lastGateIdx = gateIdx % N;
    kart.missedCp = false;
    if (kart.cpIndex >= CHECKPOINTS.length) {
      // Crossed start/finish with every gate banked: lap counts.
      kart.bestLap = Math.min(kart.bestLap, race.time - kart.lapStart);
      kart.lapStart = race.time;
      kart.cpIndex = 0;
      if (kart.lap >= LAPS) {
        kart.finished = true; kart.finishTime = race.time;
        kart.prog = LAPS * N + 1;
        emit(race, 'finish', kart, kart.isPlayer ? 'FINISH!' : `${kart.name} finished`);
        spawnParticles(race, kart.x, kart.y, 'confetti', 46, kart.color);
        return;
      }
      kart.lap += 1;
      if (kart.isPlayer) emit(race, 'lap', kart, kart.lap === LAPS ? '🏁 FINAL LAP!' : `Lap ${kart.lap} / ${LAPS}`);
    } else {
      kart.cpIndex += 1;
      if (kart.isPlayer) emit(race, 'checkpoint', kart, `✔ Checkpoint ${kart.cpIndex}/${CHECKPOINTS.length}`);
    }
  } else {
    // Past the gate's sample window without passing through it: missed.
    let past = near.idx - gateIdx;
    if (past > N / 2) past -= N;
    if (past < -N / 2) past += N;
    if (past > 26 && past < N * 0.4 && !kart.missedCp) {
      kart.missedCp = true;
      emit(race, 'missed', kart, kart.isPlayer ? '⚠ Missed checkpoint — lap will not count! Go back through the gold gate' : '');
    }
    if (kart.missedCp && past < -10) kart.missedCp = false; // went back for it
  }
  // Standings progress: position within the current gate segment, clamped
  // at the next gate so a cut can never gain places.
  const segStart = kart.cpIndex === 0 ? 0 : CHECKPOINTS[kart.cpIndex - 1];
  const segEnd = gateFrac(kart.cpIndex);
  let frac = near.idx / N;
  if (kart.cpIndex === 0 && frac > 0.9) frac -= 1; // start grid, just behind the line
  const within = clamp(frac, segStart - 0.06, segEnd);
  kart.prog = (kart.lap - 1) * N + within * N;
}

function updateKart(race, kart, input, dt) {
  const track = race.track;
  kart.boostT = Math.max(0, kart.boostT - dt);
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.invulnT = Math.max(0, kart.invulnT - dt);
  kart.padCd = Math.max(0, kart.padCd - dt);
  kart.penaltyT = Math.max(0, kart.penaltyT - dt);
  kart.itemPopT = Math.max(0, kart.itemPopT - dt);
  if (kart.penaltyT > 0) input = { throttle: 0, steer: 0, drift: false };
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
    if (wantDrift && !kart.drifting) { kart.drifting = true; kart.driftDir = Math.sign(input.steer); kart.driftTime = 0; }
    if (kart.drifting) {
      if (!input.drift || fSpeed < 150) {
        // Release: charged drift becomes a boost — the core skill move.
        if (kart.driftCharge > 0.55) {
          kart.boostT = Math.max(kart.boostT, kart.driftCharge > 1.25 ? 1.5 : 0.85);
          emit(race, 'drift-boost', kart, kart.isPlayer ? (kart.driftCharge > 1.25 ? '🔥 MAX drift boost!' : 'Drift boost!') : '');
          spawnParticles(race, kart.x, kart.y, 'flame', 16, kart.driftCharge > 1.25 ? '#ff5d8f' : '#57c7ff');
        }
        kart.drifting = false; kart.driftCharge = 0; kart.driftTime = 0;
      } else {
        kart.driftTime += dt;
        kart.driftCharge = Math.min(1.6, kart.driftCharge + dt * kart.mul.drift);
        if (race.rng() < 0.75)
          race.particles.push({ x: kart.x - fx * 18, y: kart.y - fy * 18, vx: -kart.vx * 0.12, vy: -kart.vy * 0.12, life: 0, maxLife: 0.55, size: 6 + race.rng() * 7, color: kart.driftCharge > 1.25 ? '#ffb3cd' : '#e8ecf5', kind: 'smoke' });
      }
    }
    // Drift turn rate fades the longer Shift is held and the slip angle is
    // capped against the velocity direction, so holding Shift + steer can
    // never wind the kart into a 360 spin — grip always recovers.
    const driftFade = kart.drifting ? Math.max(0.25, 1 - kart.driftTime * 0.55) : 1;
    const turnRate = (kart.drifting ? 2.7 * driftFade : 2.35) * kart.mul.handling;
    kart.heading += input.steer * turnRate * speedFactor * dt * (kart.drifting ? 0.8 + Math.abs(input.steer) * 0.3 : 1);
    if (kart.drifting && kart.speed > 60) {
      const velAngle = Math.atan2(kart.vy, kart.vx);
      const slip = angleWrap(kart.heading - velAngle);
      const maxSlip = 0.82;
      if (slip * kart.driftDir > maxSlip) kart.heading = velAngle + kart.driftDir * maxSlip;
      if (slip * kart.driftDir < -0.25) kart.heading = velAngle - kart.driftDir * 0.25;
    }
    const nfx = Math.cos(kart.heading), nfy = Math.sin(kart.heading);
    fSpeed = kart.vx * nfx + kart.vy * nfy;
    lSpeed = -kart.vx * nfy + kart.vy * nfx;
    const cap = kart.boostT > 0 ? BOOST_SPEED : MAX_SPEED * kart.mul.speed * (kart.isPlayer ? 1 : kart.skill * race.difficulty.aiSpeed + 0.008);
    if (input.throttle > 0 && fSpeed < cap) fSpeed += (kart.boostT > 0 ? 520 : 315 * kart.mul.accel) * input.throttle * dt;
    if (input.throttle < 0) fSpeed += (fSpeed > 12 ? -560 : -210) * -input.throttle * dt;
    fSpeed = Math.max(fSpeed, -128);
    const grip = kart.drifting ? 2.1 + Math.min(3.4, kart.driftTime * 2.2) : 8.5; // grip recovers mid-drift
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
  kart.idx = near.idx;
  kart.offroad = surfaceAt(track, kart.x, kart.y, near) === 'offroad';
  kart.wrongWay = Math.abs(angleWrap(kart.heading - near.angle)) > 2.05 && kart.speed > 90 && !kart.finished;
  updateCheckpoints(race, kart, near, dt);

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
      kart.item = rollItem(race, kart); kart.itemTimer = 0.5 + race.rng() * 1.8;
      kart.lastItem = kart.item; kart.itemPopT = 1.4;
      emit(race, 'pickup', kart, kart.isPlayer ? `${ITEMS[kart.item].icon} Got ${ITEMS[kart.item].label}!` : '', kart.item);
      spawnParticles(race, box.x, box.y, 'spark', 30, '#ffd23f');
      spawnParticles(race, kart.x, kart.y, 'ring', 1, '#ffd23f');
      break;
    }
  }
}

export function updateRace(race, dt, playerInputs, autopilot = false) {
  race.time += dt;
  const inputs = Array.isArray(playerInputs) ? playerInputs : [playerInputs];
  for (const kart of race.karts) {
    const input = (kart.isPlayer && !autopilot)
      ? (inputs[kart.playerNo - 1] || { throttle: 0, steer: 0, drift: false })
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
        spawnParticles(race, p.x, p.y, 'spark', 34, '#ff7b33');
        spawnParticles(race, p.x, p.y, 'ring', 1, '#ffb84d');
        return false;
      }
    }
    return p.life > 0;
  });
  race.slicks = race.slicks.filter((s) => {
    s.age += dt;
    for (const k of race.karts) {
      if (Math.hypot(k.x - s.x, k.y - s.y) < 27 && !(k.id === s.owner && s.age < 1.6)) {
        if (spinKart(race, k, 'bubble slick')) { spawnParticles(race, s.x, s.y, 'splash', 30, '#9adcff'); return false; }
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
  const p = pointAt(race.track, kart.missedCp ? kart.lastGateIdx : kart.idx, 0);
  if (kart.missedCp) kart.idx = ((Math.round(kart.lastGateIdx) % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES;
  kart.x = p.x; kart.y = p.y; kart.heading = p.angle;
  kart.vx = 0; kart.vy = 0; kart.spinT = 0; kart.drifting = false; kart.driftCharge = 0;
}
