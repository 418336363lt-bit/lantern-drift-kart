// Lantern Drift — game loop, input, menus, screenshot staging and autotest.
import { TRACKS, DIFFICULTY, LAPS, TRACK_SAMPLES, RACERS } from './config.js';
import { buildTrack, pointAt } from './track.js';
import { createRace, updateRace, useItem, resetKartToTrack, spawnParticles, standings, statMul } from './race.js';
import { drawScene, drawKartPreview } from './render.js';
import { GameAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const menu = document.getElementById('menu');
const params = new URLSearchParams(location.search);
const audio = new GameAudio();

let trackKey = TRACKS[params.get('track')] ? params.get('track') : 'market';
let players = params.get('players') === '2' ? 2 : 1;
const picks = [0, 1];
let pickingFor = 0;
let diffKey = 'spicy';
let race = null;
const view = { state: 'menu', time: 0, countdown: 0, banner: '', bannerT: 0, toast: '', toastT: 0, dt: 1 / 60, cams: {}, snapCam: true };
let finishDelay = 0, lastCount = 99;
const keys = new Set();
const shot = params.get('shot');

function newRace(seed = (Date.now() % 100000) + 7) {
  race = createRace(buildTrack(TRACKS[trackKey]), DIFFICULTY[diffKey], seed, players, picks);
  view.cams = {}; view.snapCam = true;
  view.banner = ''; view.toast = ''; view.bannerT = 0; view.toastT = 0;
  finishDelay = 0; lastCount = 99;
}

function startRace() {
  audio.ensure();
  newRace();
  menu.classList.add('hidden');
  view.state = 'countdown';
  view.countdown = 3.2;
}

function playerInputs() {
  const p1 = {
    throttle: keys.has('KeyW') || (players === 1 && keys.has('ArrowUp')) ? 1
      : keys.has('KeyS') || (players === 1 && keys.has('ArrowDown')) ? -1 : 0,
    steer: (keys.has('KeyD') || (players === 1 && keys.has('ArrowRight')) ? 1 : 0)
      - (keys.has('KeyA') || (players === 1 && keys.has('ArrowLeft')) ? 1 : 0),
    drift: keys.has('ShiftLeft') || (players === 1 && keys.has('ShiftRight')),
  };
  const p2 = {
    throttle: keys.has('ArrowUp') ? 1 : keys.has('ArrowDown') ? -1 : 0,
    steer: (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0),
    drift: keys.has('ShiftRight') || keys.has('Numpad0'),
  };
  return [p1, p2];
}

function showToast(text) { view.toast = text; view.toastT = 2.4; }
function showBanner(text) { view.banner = text; view.bannerT = 2.1; }

function drainEvents() {
  for (const e of race.events) {
    if (e.text && (e.kart?.isPlayer || e.type === 'hit')) showToast(e.text);
    if (e.type === 'lap' && e.kart?.isPlayer) showBanner(e.text);
    if (e.kart?.isPlayer || e.type === 'hit') audio.chime(e.type);
  }
  race.events.length = 0;
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  view.time += dt;
  view.dt = dt;
  if (!shot) {
    view.bannerT = Math.max(0, view.bannerT - dt);
    view.toastT = Math.max(0, view.toastT - dt);
  }

  if (shot) { drawScene(ctx, race, view); return; }

  for (const k of race.karts) if (k.isPlayer)
    k.markerBig = (view.state === 'countdown' || (view.state === 'racing' && race.time < 4)) ? 1 : 0;
  if (view.state === 'countdown') {
    view.countdown -= dt;
    const n = Math.ceil(view.countdown);
    if (n !== lastCount && n >= 1 && n <= 3) { lastCount = n; audio.chime('count'); }
    if (view.countdown <= 0) {
      view.state = 'racing'; race.started = true;
      showBanner('GO!'); audio.chime('go');
    }
  } else if (view.state === 'racing' || view.state === 'finished') {
    // Fixed-step physics so handling is identical at any refresh rate.
    let steps = Math.max(1, Math.round(dt / (1 / 60)));
    for (let i = 0; i < steps; i++) updateRace(race, dt / steps, playerInputs());
    drainEvents();
    const player = race.karts[0];
    const humansDone = race.karts.filter((k) => k.isPlayer).every((k) => k.finished);
    if (humansDone && view.state === 'racing') {
      finishDelay += dt;
      if (finishDelay > 1.4) { view.state = 'finished'; audio.chime('finish'); }
    }
    if (view.state === 'finished' && Math.random() < 0.25)
      spawnParticles(race, player.x + (Math.random() - 0.5) * 260, player.y + (Math.random() - 0.5) * 260, 'confetti', 8, ['#ffd23f', '#ff8c66', '#7be0c3', '#ff9ecb'][Math.floor(Math.random() * 4)]);
    audio.update(Math.min(1, player.speed / 560), true);
  } else {
    audio.update(0, false);
  }
  drawScene(ctx, race, view);
}

// ---- Kart select: 8 balanced karts, canvas previews, stat bars ------------
const STAT_LABELS = [['speed', 'SPD', '#ff8c66'], ['accel', 'ACC', '#ffd23f'], ['handling', 'HND', '#7be0c3'], ['drift', 'DRF', '#ff9ecb']];
function buildKartSelect() {
  const host = document.getElementById('kart-select');
  host.innerHTML = '';
  const picker = document.createElement('div');
  picker.className = 'picker';
  for (let i = 0; i < players; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = players > 1 ? `P${i + 1} choose kart` : 'Choose your kart';
    if (pickingFor === i) b.classList.add('active');
    b.addEventListener('click', () => { pickingFor = i; buildKartSelect(); });
    picker.appendChild(b);
  }
  host.appendChild(picker);
  const cards = document.createElement('div');
  cards.className = 'cards';
  RACERS.forEach((racer, idx) => {
    const card = document.createElement('div');
    card.className = 'kart-card'
      + (picks[0] === idx ? ' pick1' : '')
      + (players > 1 && picks[1] === idx ? ' pick2' : '');
    const badge = picks[0] === idx ? (players > 1 ? '★ P1' : '★ YOU')
      : players > 1 && picks[1] === idx ? '★ P2' : '';
    card.innerHTML = `<div class="badge" style="color:${picks[0] === idx ? '#ffd23f' : '#57c7ff'}">${badge}</div>`
      + `<canvas width="144" height="104"></canvas>`
      + `<div class="kname">${racer.kart}</div><div class="kdriver">${racer.name}</div>`
      + STAT_LABELS.map(([key, label, col]) =>
          `<div class="stat"><b>${label}</b><span class="bar"><i style="width:${racer.stats[key] * 12.5}%;background:${col}"></i></span>${racer.stats[key]}</div>`).join('');
    drawKartPreview(card.querySelector('canvas').getContext('2d'), racer, 144, 104);
    card.addEventListener('click', () => {
      audio.ensure();
      const other = 1 - pickingFor;
      if (players > 1 && picks[other] === idx) picks[other] = picks[pickingFor]; // swap, never duplicate
      picks[pickingFor] = idx;
      if (players > 1 && pickingFor === 0) pickingFor = 1;
      buildKartSelect();
      newRace(11);
    });
    cards.appendChild(card);
  });
  host.appendChild(cards);
}

// ---- Menu wiring -----------------------------------------------------------
function wireChoice(id, fn) {
  document.getElementById(id).addEventListener('click', (e) => {
    audio.ensure(); fn();
    for (const b of e.target.parentElement.querySelectorAll('.choice')) b.classList.remove('selected');
    e.target.classList.add('selected');
  });
}
for (const key of Object.keys(TRACKS))
  wireChoice(`track-${key}`, () => { trackKey = key; newRace(11); });
document.getElementById('track-random').addEventListener('click', (e) => {
  audio.ensure();
  const keys2 = Object.keys(TRACKS);
  trackKey = keys2[Math.floor(Math.random() * keys2.length)];
  for (const b of e.target.parentElement.querySelectorAll('.choice')) b.classList.remove('selected');
  document.getElementById(`track-${trackKey}`).classList.add('selected');
  newRace(11);
  showToast(`🎲 ${TRACKS[trackKey].label}`);
});
wireChoice('mode-1p', () => { players = 1; pickingFor = 0; buildKartSelect(); newRace(11); });
wireChoice('mode-2p', () => { players = 2; pickingFor = 0; buildKartSelect(); newRace(11); });
wireChoice('diff-cozy', () => { diffKey = 'cozy'; });
wireChoice('diff-spicy', () => { diffKey = 'spicy'; });
wireChoice('diff-fiery', () => { diffKey = 'fiery'; });
document.getElementById('start').addEventListener('click', startRace);
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (view.state === 'racing') useItem(race, race.karts[0]);
});

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  audio.ensure();
  const player = race.karts[0];
  if (e.code === 'Space' && view.state === 'racing') useItem(race, player);
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && view.state === 'racing' && players > 1) useItem(race, race.karts[1]);
  if (e.code === 'KeyR' && view.state === 'racing') { resetKartToTrack(race, player); showToast('P1 back on track!'); }
  if (e.code === 'Slash' && view.state === 'racing' && players > 1) { resetKartToTrack(race, race.karts[1]); showToast('P2 back on track!'); }
  if (e.code === 'KeyM') showToast(audio.toggleMute() ? '🔇 Muted' : '🔊 Sound on');
  if (e.code === 'KeyP' && (view.state === 'racing' || view.state === 'paused'))
    view.state = view.state === 'paused' ? 'racing' : 'paused';
  if (e.code === 'Enter' && (view.state === 'menu' || view.state === 'finished') && players === 1) startRace();
  if (e.code === 'Space' && (view.state === 'menu' || view.state === 'finished')) startRace();
  if (e.code === 'Escape' && view.state !== 'menu') {
    view.state = 'menu'; menu.classList.remove('hidden'); newRace(11);
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));

// ---- Screenshot staging: real renders of staged race moments ---------------
function place(kart, idx, lateral, speed, lap = 1, headingOffset = 0) {
  const p = pointAt(race.track, idx, lateral);
  kart.x = p.x; kart.y = p.y;
  kart.heading = p.angle + headingOffset;
  kart.vx = Math.cos(p.angle) * speed; kart.vy = Math.sin(p.angle) * speed;
  kart.speed = speed;
  kart.idx = ((Math.round(idx) % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES;
  kart.prog = (lap - 1) * TRACK_SAMPLES + idx;
  kart.lap = lap;
  const frac = ((idx % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES / TRACK_SAMPLES;
  kart.cpIndex = [0.18, 0.42, 0.66, 0.90].filter((f) => frac > f).length;
  kart.missedCp = false; kart.markerBig = 0;
}
function stageShot(name) {
  menu.classList.add('hidden');
  const k = race.karts, N = TRACK_SAMPLES;
  race.time = 21.4;
  if (name === 'grid') {
    view.state = 'countdown'; view.countdown = 2.4; race.time = 0;
    k[0].item = null; k[0].markerBig = 1;
  } else if (name === 'race') {
    view.state = 'racing';
    const base = 0.145 * N;
    place(k[1], base + 26, -38, 452, 2);            // Momo ahead — player is 2nd
    place(k[0], base, 18, 486, 2, 0.40);            // player mid-drift
    place(k[3], base - 15, -52, 440, 2);
    place(k[2], base - 30, 48, 428, 2);
    place(k[4], base - 52, -14, 414, 2);
    place(k[5], base - 74, 40, 402, 2);
    place(k[6], base - 96, -44, 396, 2);
    place(k[7], base - 118, 8, 388, 2);
    k[0].drifting = true; k[0].driftCharge = 1.32; k[0].boostT = 0.9; k[0].item = 'chili';
    k[0].bestLap = 11.8;
    for (let i = 0; i < 26; i++)
      race.particles.push({ x: k[0].x - Math.cos(k[0].heading) * (18 + i * 3), y: k[0].y - Math.sin(k[0].heading) * (18 + i * 3) + (i % 5 - 2) * 7, vx: 0, vy: 0, life: i * 0.012, maxLife: 0.7, size: 8 + i * 0.35, color: '#ffb3cd', kind: 'smoke' });
    showBanner('LAP 2 / 5'); showToast('🔥 MAX drift boost!');
  } else if (name === 'item') {
    view.state = 'racing'; race.time = 34.9;
    if (race.players > 1) { k[1].item = 'firecracker'; k[1].itemPopT = 1.2; k[1].lastItem = 'firecracker'; }
    const base = 0.678 * N;
    place(k[3], base + 44, -30, 430, 3);
    place(k[1], base + 24, 34, 96, 3, 1.9);         // Momo spinning from the hit
    place(k[0], base, -6, 452, 3);
    place(k[2], base - 22, 52, 436, 3);
    place(k[4], base - 46, -48, 420, 3);
    place(k[5], base - 70, 22, 408, 3);
    place(k[6], base - 94, -30, 398, 3);
    place(k[7], base - 116, 44, 390, 3);
    k[1].spinT = 0.85;
    k[0].shieldT = 6.5; k[0].item = 'chili'; k[0].itemPopT = 1.25; k[0].lastItem = 'chili'; k[0].bestLap = 11.2;
    const fx = Math.cos(k[0].heading), fy = Math.sin(k[0].heading);
    race.projectiles.push({ x: k[0].x + fx * 118, y: k[0].y + fy * 118, heading: k[0].heading, speed: 660, owner: 0, life: 2 });
    race.slicks.push({ x: k[0].x - fx * 86, y: k[0].y - fy * 86, owner: 2, age: 2 });
    spawnParticles(race, k[1].x, k[1].y, 'spark', 20, '#ff7b33');
    showBanner('⚡ MARKET ALLEY'); showToast('🧨 Direct hit on Momo!');
  } else if (name === 'finish') {
    view.state = 'racing'; race.time = 58.6;
    place(k[0], 10, 0, 478, LAPS);
    k[0].prog = LAPS * N + 10; k[0].finished = true; k[0].finishTime = 58.6; k[0].bestLap = 11.0;
    k[0].boostT = 0.7; k[0].item = 'chili';
    place(k[3], N - 16, -42, 448, LAPS);
    place(k[1], N - 34, 40, 438, LAPS);
    place(k[2], N - 58, -8, 426, LAPS);
    place(k[4], N - 84, 48, 414, LAPS);
    place(k[5], N - 110, -46, 404, LAPS);
    place(k[6], N - 138, 16, 394, LAPS);
    place(k[7], N - 166, -20, 386, LAPS);
    for (const col of ['#ffd23f', '#ff8c66', '#7be0c3', '#ff9ecb'])
      spawnParticles(race, k[0].x + (race.rng() - 0.5) * 300, k[0].y + (race.rng() - 0.5) * 300, 'confetti', 26, col);
    showBanner('🏁 FINISH — 1st!'); showToast('You cross the line first!');
  }
  standings(race).forEach((kart, i) => { kart.place = i + 1; });
  view.bannerT = 2; view.toastT = 2;
}

// ---- Headless autotest: drive a full race and assert the systems work -----
function runAutotest() {
  const checks = [];
  const assert = (name, ok) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  // Every track loads and a full autopilot race finishes on it.
  for (const key of Object.keys(TRACKS)) {
    const r = createRace(buildTrack(TRACKS[key]), DIFFICULTY.spicy, 11, 1);
    let steps = 0, pickups = 0, cps = 0;
    while (!r.karts[0].finished && steps < 60 * 240) {
      updateRace(r, 1 / 60, null, true);
      for (const e of r.events) {
        if (e.type === 'pickup') pickups++;
        if (e.type === 'checkpoint') cps++;
      }
      r.events.length = 0; steps++;
    }
    assert(`${key} race finishes`, r.karts[0].finished && r.karts[0].lap === LAPS);
    assert(`${key} checkpoints banked`, cps >= 20);
    assert(`${key} pickups`, pickups > 0);
    if (key === trackKey) { race = r; }
  }
  const p = race.karts[0];
  assert('places assigned 1-8', new Set(race.karts.map((k) => k.place)).size === 8);
  assert('best lap recorded', isFinite(p.bestLap));
  // Drift: holding Shift+steer 4 s must not spin the kart in place.
  {
    const r = createRace(buildTrack(TRACKS.market), DIFFICULTY.spicy, 3, 1);
    const k = r.karts[0], pt = pointAt(r.track, 100, 0);
    k.x = pt.x; k.y = pt.y; k.heading = pt.angle; k.idx = 100;
    k.vx = Math.cos(pt.angle) * 420; k.vy = Math.sin(pt.angle) * 420;
    let maxSlip = 0;
    for (let i = 0; i < 240; i++) {
      updateRace(r, 1 / 60, [{ throttle: 1, steer: 1, drift: true }]);
      const slip = Math.abs(Math.atan2(Math.sin(k.heading - Math.atan2(k.vy, k.vx)), Math.cos(k.heading - Math.atan2(k.vy, k.vx))));
      maxSlip = Math.max(maxSlip, slip);
    }
    assert('drift slip capped', maxSlip < 1.0);
    assert('drift keeps speed', Math.hypot(k.vx, k.vy) > 180);
  }
  // Checkpoint skip: teleport past gate 1 -> missed, progress frozen at gate.
  {
    const r = createRace(buildTrack(TRACKS.market), DIFFICULTY.spicy, 3, 1);
    const k = r.karts[0], pt = pointAt(r.track, 0.30 * TRACK_SAMPLES, 0);
    k.x = pt.x; k.y = pt.y; k.heading = pt.angle; k.idx = Math.round(0.30 * TRACK_SAMPLES);
    k.vx = Math.cos(pt.angle) * 300; k.vy = Math.sin(pt.angle) * 300;
    let missed = false;
    for (let i = 0; i < 120; i++) {
      updateRace(r, 1 / 60, [{ throttle: 1, steer: 0, drift: false }]);
      for (const e of r.events) if (e.type === 'missed') missed = true;
      r.events.length = 0;
    }
    assert('missed checkpoint flagged', missed && k.missedCp && k.cpIndex === 0);
    assert('cut gains no progress', k.prog <= 0.18 * TRACK_SAMPLES + 1);
  }
  // Wrong way 3 s -> reset + penalty.
  {
    const r = createRace(buildTrack(TRACKS.market), DIFFICULTY.spicy, 3, 1);
    const k = r.karts[0], pt = pointAt(r.track, 100, 0);
    k.x = pt.x; k.y = pt.y; k.heading = pt.angle + Math.PI; k.idx = 100;
    k.vx = Math.cos(k.heading) * 300; k.vy = Math.sin(k.heading) * 300;
    let pen = false;
    for (let i = 0; i < 60 * 6 && !pen; i++) {
      updateRace(r, 1 / 60, [{ throttle: 1, steer: 0, drift: false }]);
      for (const e of r.events) if (e.type === 'penalty') pen = true;
      r.events.length = 0;
    }
    assert('wrong-way penalty', pen && k.penaltyT > 0);
  }
  // 2P split-screen race runs with two human inputs.
  {
    const r = createRace(buildTrack(TRACKS.harbor), DIFFICULTY.spicy, 5, 2);
    for (let i = 0; i < 900; i++)
      updateRace(r, 1 / 60, [{ throttle: 1, steer: 0, drift: false }, { throttle: 1, steer: 0, drift: false }]);
    assert('2P both humans racing', r.karts[0].isPlayer && r.karts[1].isPlayer && r.karts[0].prog > 50 && r.karts[1].prog > 50);
  }
  // Kart select: balanced stats, picks respected, no duplicates.
  assert('all karts total 20 stat points',
    RACERS.every((r) => Object.values(r.stats).reduce((a, b) => a + b, 0) === 20));
  assert('baseline kart multipliers are 1.0',
    Object.values(statMul(RACERS[0].stats)).every((v) => Math.abs(v - 1) < 1e-9));
  {
    const r = createRace(buildTrack(TRACKS.market), DIFFICULTY.spicy, 5, 2, [3, 5]);
    const idxs = r.karts.map((k) => k.racerIdx);
    assert('2P picks respected', r.karts[0].racerIdx === 3 && r.karts[1].racerIdx === 5);
    assert('no duplicate karts', new Set(idxs).size === 8);
    assert('fast kart top-speed edge, slow kart accel edge',
      statMul(RACERS[1].stats).speed > 1 && statMul(RACERS[2].stats).accel > 1);
  }
  assert('kart select cards rendered', document.querySelectorAll('.kart-card').length === 8);
  const pass = checks.every((c) => c.startsWith('PASS'));
  document.title = `AUTOTEST ${pass ? 'PASS' : 'FAIL'} place=${p.place} time=${p.finishTime.toFixed(1)}`;
  document.getElementById('toast').textContent =
    `AUTOTEST ${pass ? 'PASS' : 'FAIL'} · place ${p.place}/8 · time ${p.finishTime.toFixed(1)}s · ` + checks.join(' · ');
  console.log(document.title, checks);
  view.state = 'finished';
}

buildKartSelect();
newRace(Number(params.get('seed')) || 11);
if (shot) stageShot(shot);
if (params.get('autotest')) { menu.classList.add('hidden'); runAutotest(); }
requestAnimationFrame(frame);
