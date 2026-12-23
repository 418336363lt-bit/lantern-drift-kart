// Lantern Drift — shared constants: racers, items, tracks, difficulty.
export const LAPS = 5;
export const RACER_COUNT = 8;
export const TRACK_SAMPLES = 720;

// Eight selectable karts. Stats are strictly balanced: every kart totals
// exactly 20 points across speed / accel / handling / drift — only the
// emphasis differs, so there is no strictly-best kart.
export const RACERS = [
  { name: 'Momo', kart: 'Lantern Runner', color: '#e23b3b', dark: '#8f1d1d', helmet: '#ffd23f', skill: 1.00,
    pattern: 'stripe', stats: { speed: 5, accel: 5, handling: 5, drift: 5 } },
  { name: 'Bao', kart: 'Chili Rocket', color: '#ff8c42', dark: '#a34d12', helmet: '#fff3e0', skill: 0.995,
    pattern: 'flame', stats: { speed: 7, accel: 6, handling: 4, drift: 3 } },
  { name: 'Pip', kart: 'River Skipper', color: '#2ec4b6', dark: '#14746a', helmet: '#e0fff9', skill: 0.988,
    pattern: 'wave', stats: { speed: 4, accel: 7, handling: 6, drift: 3 } },
  { name: 'Nana', kart: 'Plum Dancer', color: '#4d96ff', dark: '#1d4f9e', helmet: '#ffe9b8', skill: 1.00,
    pattern: 'dots', stats: { speed: 5, accel: 4, handling: 7, drift: 4 } },
  { name: 'Kiki', kart: 'Starlight', color: '#b565d8', dark: '#6d2f8f', helmet: '#ffd6f2', skill: 0.98,
    pattern: 'star', stats: { speed: 6, accel: 4, handling: 4, drift: 6 } },
  { name: 'Suki', kart: 'Bamboo Dart', color: '#ffd23f', dark: '#a87e00', helmet: '#e23b3b', skill: 0.972,
    pattern: 'bolt', stats: { speed: 4, accel: 6, handling: 5, drift: 5 } },
  { name: 'Rolo', kart: 'Pine Drifter', color: '#6bcb77', dark: '#2f7a3a', helmet: '#ffffff', skill: 0.985,
    pattern: 'leaf', stats: { speed: 5, accel: 5, handling: 4, drift: 6 } },
  { name: 'Yuki', kart: 'Snow Comet', color: '#f4f1de', dark: '#8a8464', helmet: '#4d96ff', skill: 0.962,
    pattern: 'check', stats: { speed: 6, accel: 5, handling: 6, drift: 3 } },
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
    label: 'Lantern Market', icon: '🏮', theme: 'market',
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
    label: 'Riverbend Pines', icon: '🌊', theme: 'pine',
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
  snow: {
    label: 'Snowpeak Pass', icon: '❄️', theme: 'snow',
    width: 200,
    sky: ['#24365e', '#3d5a8a'],
    ground: '#c9d8ea',
    groundAlt: '#bcd0e6',
    road: '#5a6a86', roadAlt: '#667892',
    points: [
      [0, 0], [620, -140], [1080, 40], [1280, 420], [980, 640], [1120, 980],
      [760, 1260], [360, 1120], [520, 760], [180, 560], [-40, 820], [-220, 420],
      [-160, 120],
    ],
    shortcut: { from: 0.70, to: 0.82, width: 96, label: 'ICE TUNNEL' },
    boostPads: [0.10, 0.30, 0.56, 0.86],
    itemRows: [0.22, 0.46, 0.68, 0.94],
  },
  harbor: {
    label: 'Harbor Lights', icon: '⚓', theme: 'harbor',
    width: 192,
    sky: ['#12283f', '#1f4a63'],
    ground: '#2c4a56',
    groundAlt: '#33545f',
    road: '#414a5e', roadAlt: '#4a5468',
    points: [
      [0, 0], [700, 30], [1150, -60], [1420, 300], [1180, 620], [700, 540],
      [560, 900], [900, 1200], [480, 1400], [60, 1180], [240, 760], [-60, 480],
      [-180, 160],
    ],
    shortcut: { from: 0.47, to: 0.58, width: 94, label: 'DOCK CUT' },
    boostPads: [0.07, 0.26, 0.64, 0.88],
    itemRows: [0.15, 0.38, 0.72, 0.95],
  },
};

// Checkpoint gates (sample fractions) must be passed in order for a lap to
// count. They deliberately avoid every track's shortcut span, so the alley
// stays legal while cutting across the infield earns nothing.
export const CHECKPOINTS = [0.18, 0.42, 0.66, 0.90];

export const DIFFICULTY = {
  cozy:  { label: 'Cozy',  aiSpeed: 0.935, aiItemRate: 0.45 },
  spicy: { label: 'Spicy', aiSpeed: 0.998, aiItemRate: 0.75 },
  fiery: { label: 'Fiery', aiSpeed: 1.048, aiItemRate: 0.95 },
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