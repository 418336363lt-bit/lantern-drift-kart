// Lantern Drift — shared constants: racers, items, tracks, difficulty.
export const LAPS = 5;
export const RACER_COUNT = 8;
export const TRACK_SAMPLES = 720;

export const RACERS = [
  { name: 'You',    color: '#e23b3b', dark: '#8f1d1d', helmet: '#ffd23f', skill: 1.00 },
  { name: 'Momo',   color: '#ff8c42', dark: '#a34d12', helmet: '#fff3e0', skill: 0.985 },
  { name: 'Bao',    color: '#2ec4b6', dark: '#14746a', helmet: '#e0fff9', skill: 0.975 },
  { name: 'Pip',    color: '#4d96ff', dark: '#1d4f9e', helmet: '#ffe9b8', skill: 0.99 },
  { name: 'Nana',   color: '#b565d8', dark: '#6d2f8f', helmet: '#ffd6f2', skill: 0.965 },
  { name: 'Kiki',   color: '#ffd23f', dark: '#a87e00', helmet: '#e23b3b', skill: 0.955 },
  { name: 'Suki',   color: '#6bcb77', dark: '#2f7a3a', helmet: '#ffffff', skill: 0.97 },
  { name: 'Rolo',   color: '#f4f1de', dark: '#8a8464', helmet: '#4d96ff', skill: 0.945 },
];

export const ITEMS = {
  chili:      { icon: '🌶', label: 'CHILI BOOST',    hint: 'Space: turbo!' },
  firecracker:{ icon: '🧨', label: 'FIRECRACKER',    hint: 'Space: launch ahead' },
  shield:     { icon: '🛡', label: 'LANTERN SHIELD', hint: 'Space: bubble up' },
  slick:      { icon: '🫧', label: 'BUBBLE SLICK',   hint: 'Space: drop behind' },
};

// Control points are [x, y] around a closed loop, start line near index 0 heading +x.
export const TRACKS = {
  market: {
    label: 'Lantern Market',
    width: 188,
    sky: ['#1d2a52', '#31477e'],
    ground: '#274435',
    groundAlt: '#2a4a3b',
    points: [
      [0, 0], [540, -20], [960, 60], [1240, 280], [1210, 620], [900, 760],
      [980, 1060], [700, 1330], [300, 1300], [40, 1010], [200, 720], [10, 430],
      [-130, 210], [-150, 60],
    ],
    // Shortcut alley: a chord cutting the western market bulge (sample fractions).
    shortcut: { from: 0.695, to: 0.845, width: 92, label: 'MARKET ALLEY' },
    boostPads: [0.08, 0.27, 0.55, 0.78],
    itemRows: [0.16, 0.38, 0.62, 0.80],
  },
  river: {
    label: 'Riverbend Pines',
    width: 196,
    sky: ['#173a4d', '#2a5f74'],
    ground: '#1f4638',
    groundAlt: '#265442',
    points: [
      [0, 0], [560, 40], [1020, -120], [1400, 140], [1380, 560], [1040, 760],
      [1080, 1120], [720, 1340], [300, 1240], [80, 900], [420, 700], [380, 380],
      [60, 260],
    ],
    shortcut: { from: 0.52, to: 0.63, width: 96, label: 'PINE CUT' },
    boostPads: [0.12, 0.34, 0.66, 0.9],
    itemRows: [0.2, 0.45, 0.7, 0.84],
  },
};

export const DIFFICULTY = {
  cozy:  { label: 'Cozy',  aiSpeed: 0.90, aiItemRate: 0.35 },
  spicy: { label: 'Spicy', aiSpeed: 0.965, aiItemRate: 0.6 },
  fiery: { label: 'Fiery', aiSpeed: 1.015, aiItemRate: 0.85 },
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
// Deterministic hash so scenery is identical every run (and in screenshots).
export function hash01(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
export function formatTime(sec) {
  if (!isFinite(sec)) return '--:--.-';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
export function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}
