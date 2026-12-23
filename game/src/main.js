// Lantern Drift — game loop, input, menus, screenshot staging and autotest.
import { TRACKS, DIFFICULTY, LAPS, TRACK_SAMPLES } from './config.js';
import { buildTrack, pointAt } from './track.js';
import { createRace, updateRace, useItem, resetKartToTrack, spawnParticles, standings } from './race.js';
import { drawScene } from './render.js';
import { GameAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const menu = document.getElementById('menu');
const params = new URLSearchParams(location.search);
const audio = new GameAudio();

let trackKey = params.get('track') === 'river' ? 'river' : 'market';
let diffKey = 'spicy';
let race = null;
const view = { state: 'menu', time: 0, countdown: 0, banner: '', bannerT: 0, toast: '', toastT: 0 };
let finishDelay = 0, lastCount = 99;
const keys = new Set();
const shot = params.get('shot');

function newRace(seed = (Date.now() % 100000) + 7) {
  race = createRace(buildTrack(TRACKS[trackKey]), DIFFICULTY[diffKey], seed);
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

function playerInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  return {
    throttle: up ? 1 : down ? -1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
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
  if (!shot) {
    view.bannerT = Math.max(0, view.bannerT - dt);
    view.toastT = Math.max(0, view.toastT - dt);
  }

  if (shot) { drawScene(ctx, race, view); return; }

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
    for (let i = 0; i < steps; i++) updateRace(race, dt / steps, playerInput());
    drainEvents();
    const player = race.karts[0];
    if (player.finished && view.state === 'racing') {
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

// ---- Menu wiring -----------------------------------------------------------
function wireChoice(id, fn) {
  document.getElementById(id).addEventListener('click', (e) => {
    audio.ensure(); fn();
    for (const b of e.target.parentElement.querySelectorAll('.choice')) b.classList.remove('selected');
    e.target.classList.add('selected');
  });
}
wireChoice('track-market', () => { trackKey = 'market'; newRace(11); });
wireChoice('track-river', () => { trackKey = 'river'; newRace(11); });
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
  if (e.code === 'KeyR' && (view.state === 'racing')) { resetKartToTrack(race, player); showToast('Back on track!'); }
  if (e.code === 'KeyM') showToast(audio.toggleMute() ? '🔇 Muted' : '🔊 Sound on');
  if (e.code === 'KeyP' && (view.state === 'racing' || view.state === 'paused'))
    view.state = view.state === 'paused' ? 'racing' : 'paused';
  if (e.code === 'Enter' && (view.state === 'menu' || view.state === 'finished')) startRace();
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
}
function stageShot(name) {
  menu.classList.add('hidden');
  const k = race.karts, N = TRACK_SAMPLES;
  race.time = 21.4;
  if (name === 'grid') {
    view.state = 'countdown'; view.countdown = 2.4; race.time = 0;
    k[0].item = null;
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
    k[0].shieldT = 6.5; k[0].item = 'slick'; k[0].bestLap = 11.2;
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
  let steps = 0, sawPickup = false, sawLap = false;
  race.karts[0].item = 'chili';
  assert('item use boosts', useItem(race, race.karts[0]) && race.karts[0].boostT > 0);
  race.karts[1].item = 'firecracker';
  useItem(race, race.karts[1]);
  assert('firecracker launches', race.projectiles.length > 0);
  while (!race.karts[0].finished && steps < 60 * 300) {
    updateRace(race, 1 / 60, null, true);
    for (const e of race.events) {
      if (e.type === 'pickup') sawPickup = true;
      if (e.type === 'lap') sawLap = true;
    }
    race.events.length = 0;
    steps++;
  }
  const p = race.karts[0];
  assert('player finishes all laps', p.finished && p.lap === LAPS);
  assert('race time sane', p.finishTime > 35 && p.finishTime < 300);
  assert('item boxes picked up', sawPickup);
  assert('lap events fired', sawLap);
  assert('places assigned 1-8', new Set(race.karts.map((k) => k.place)).size === 8);
  assert('best lap recorded', isFinite(p.bestLap));
  const pass = checks.every((c) => c.startsWith('PASS'));
  document.title = `AUTOTEST ${pass ? 'PASS' : 'FAIL'} place=${p.place} time=${p.finishTime.toFixed(1)}`;
  document.getElementById('toast').textContent =
    `AUTOTEST ${pass ? 'PASS' : 'FAIL'} · place ${p.place}/8 · time ${p.finishTime.toFixed(1)}s · ` + checks.join(' · ');
  console.log(document.title, checks);
  view.state = 'finished';
}

newRace(Number(params.get('seed')) || 11);
if (shot) stageShot(shot);
if (params.get('autotest')) { menu.classList.add('hidden'); runAutotest(); }
requestAnimationFrame(frame);
