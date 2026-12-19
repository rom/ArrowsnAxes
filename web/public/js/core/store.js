// Persistent settings and campaign progress (localStorage), plus the
// server-provided defaults from /api/config.
const KEY_SETTINGS = 'arrowsnaxes.settings.v1';
const KEY_PROGRESS = 'arrowsnaxes.progress.v1';

export const DIFFICULTIES = [
  { id: 'super-easy', name: 'Super Easy', sway: 0.22, zone: 1.7, ai: 2.0, mult: 0.5, assist: true, lives: 6 },
  { id: 'easy', name: 'Easy', sway: 0.45, zone: 1.35, ai: 1.45, mult: 0.75, assist: true, lives: 5 },
  { id: 'normal', name: 'Normal', sway: 0.7, zone: 1.0, ai: 1.0, mult: 1, assist: false, lives: 4 },
  { id: 'hard', name: 'Hard', sway: 0.92, zone: 0.85, ai: 0.72, mult: 1.5, assist: false, lives: 3 },
  { id: 'super-hard', name: 'Super Hard', sway: 1.12, zone: 0.7, ai: 0.5, mult: 2, assist: false, lives: 3 },
  { id: 'insane', name: 'Insane', sway: 1.38, zone: 0.55, ai: 0.32, mult: 3, assist: false, lives: 2 },
];
export const diffById = (id) => DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[2];

export const ACTIONS = [
  ['up', 'Aim up'], ['down', 'Aim down'], ['left', 'Aim left'], ['right', 'Aim right'],
  ['throw', 'Throw / confirm (hold to charge)'], ['special', 'Special: call killshot'],
  ['fine', 'Fine aim (hold)'], ['view', 'Switch camera view (3D / FPV / 2D)'], ['pause', 'Pause / back'], ['skip', 'Skip cutscene'],
];
export const DEFAULT_KEYS = {
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  throw: ['Space', 'Enter'], special: ['KeyK', 'KeyX'], fine: ['ShiftLeft', 'ShiftRight'],
  pause: ['Escape', 'KeyP'], skip: ['Tab', 'KeyN'], view: ['KeyV', 'KeyC'],
};

export const THEMES = {
  oak: { name: 'Oak & Brass', bg: '#1b120c', panel: '#2a1c12', panel2: '#3b281a', text: '#f6e7cf', dim: '#bfa98a', accent: '#e6a84a', accent2: '#c0452f', good: '#7fd36b', bad: '#ff6b57' },
  neon: { name: 'Neon Club', bg: '#0b0716', panel: '#160f2b', panel2: '#22184a', text: '#f2eaff', dim: '#a796d6', accent: '#ff3fd2', accent2: '#2ef2ff', good: '#59ffa5', bad: '#ff4d6d' },
  tivoli: { name: 'Tivoli Candy', bg: '#1a0d22', panel: '#2b1336', panel2: '#41204f', text: '#fff4f8', dim: '#e6b9d0', accent: '#ffcc33', accent2: '#ff4f7b', good: '#7cf0a0', bad: '#ff5f5f' },
  forest: { name: 'Forest Range', bg: '#0e1a12', panel: '#16281b', panel2: '#22402a', text: '#eef7e6', dim: '#a9c7a0', accent: '#d9c25a', accent2: '#e0743a', good: '#9be07a', bad: '#ff7a5c' },
  midnight: { name: 'Midnight Steel', bg: '#0b1018', panel: '#141c2a', panel2: '#1f2b40', text: '#e8eef8', dim: '#93a3bd', accent: '#5ab0ff', accent2: '#ffb347', good: '#6fe3a1', bad: '#ff6a6a' },
  contrast: { name: 'High Contrast', bg: '#000000', panel: '#111111', panel2: '#222222', text: '#ffffff', dim: '#dddddd', accent: '#ffff00', accent2: '#00ffff', good: '#00ff00', bad: '#ff3030' },
};

export const VIEWS = [
  { id: '3d', name: '3D perspective', desc: 'Thrower, opponent and target in one scene, seen down the lane' },
  { id: 'fpv', name: 'First person (FPV)', desc: 'Your own eyes: the target fills the screen, your hand in the corner' },
  { id: '2d', name: '2D side view', desc: 'Classic side-on view with the target face in an inset' },
];

export const PLAYER_LOOK_DEFAULT = {
  skin: '#e8b48c', hair: 'quiff', hairColor: '#5a3620', beard: 'stubble', eyes: '#3b6ea8',
  top: 'flannel', topColor: '#b0302a', topColor2: '#2b2b2b', pants: '#33405a', shoes: '#3a2414', hat: 'none', gender: 'm',
};

const DEFAULT_SETTINGS = {
  playerName: '', theme: 'oak', difficulty: 'normal', music: 70, sfx: 85, quality: 'high',
  reducedMotion: false, view: '3d', showHints: true, aimSensitivity: 1, keys: DEFAULT_KEYS, look: PLAYER_LOOK_DEFAULT,
  touchControls: 'auto', vibrate: true, subtitles: true, lang: 'auto',
};

function load(key, def) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ? deepMerge(structuredClone(def), v) : structuredClone(def); }
  catch { return structuredClone(def); }
}
function deepMerge(a, b) {
  for (const k of Object.keys(b)) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepMerge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}

export const server = { title: 'ArrowsnAxes', demo: false, difficulty: 'normal', startLevel: 1, musicVolume: 70, sfxVolume: 85, attractTimeout: 60, maxScores: 10, version: 'dev', language: 'auto' };
export let settings = load(KEY_SETTINGS, DEFAULT_SETTINGS);
export function saveSettings() { try { localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings)); } catch { /* private mode */ } }
export function resetSettings() { settings = structuredClone(DEFAULT_SETTINGS); saveSettings(); return settings; }
export function setSettings(s) { settings = s; saveSettings(); }

export function newRun(difficulty) {
  const d = diffById(difficulty);
  return { difficulty: d.id, level: 1, unlocked: 1, score: 0, xp: 0, rank: 1, stamina: 10, strength: 10, lives: d.lives, wins: 0, losses: 0, best: {}, started: Date.now() };
}
const DEFAULT_PROGRESS = { run: null, unlockedFree: 1, seenIntro: false, stats: { throws: 0, bulls: 0, matches: 0 } };
export let progress = load(KEY_PROGRESS, DEFAULT_PROGRESS);
export function saveProgress() { try { localStorage.setItem(KEY_PROGRESS, JSON.stringify(progress)); } catch { /* ignore */ } }

// XP needed for each rank: grows gently.
export const xpForRank = (rank) => Math.round(250 * Math.pow(rank, 1.55));

export async function loadServerConfig() {
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (r.ok) Object.assign(server, await r.json());
  } catch { /* standalone file:// or offline: keep defaults */ }
  const q = new URLSearchParams(location.search);
  if (q.has('demo')) server.demo = q.get('demo') !== '0';
  if (!localStorage.getItem(KEY_SETTINGS)) {
    settings.difficulty = server.difficulty || settings.difficulty;
    settings.music = server.musicVolume ?? settings.music;
    settings.sfx = server.sfxVolume ?? settings.sfx;
    settings.lang = server.language || settings.lang;
  }
  if (q.has('lang')) settings.lang = q.get('lang');
  if (q.has('difficulty')) settings.difficulty = diffById(q.get('difficulty')).id;
}
