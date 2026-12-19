// The 40-level campaign. Bosses at 10, 20, 30 and the megaboss at 40.
export const DISCIPLINES = {
  darts: { name: 'Darts', icon: '🎯', item: 'dart', target: 'dartboard' },
  axes: { name: 'Axe throwing', icon: '🪓', item: 'axe', target: 'axe' },
  knives: { name: 'Knife throwing', icon: '🔪', item: 'knife', target: 'log' },
  archery: { name: 'Archery', icon: '🏹', item: 'bow', target: 'archery' },
  balls: { name: 'Ball games', icon: '⚾', item: 'ball', target: 'holes' },
};
export const MODES = {
  'darts-countup': { d: 'darts', name: 'Count-Up', desc: 'Highest total after the rounds wins. Triples score treble, the bull 50.' },
  'darts-clock': { d: 'darts', name: 'Around the Clock', desc: 'Hit 1 to 20 in order. Doubles skip one, triples skip two. First round the clock wins.' },
  'darts-301': { d: 'darts', name: '301 Double-Out', desc: 'Count down from 301 to exactly zero, finishing on a double or the bull. Going below 2 is a bust.' },
  'darts-501': { d: 'darts', name: '501 Double-Out', desc: 'The classic: 501 down to zero, finish on a double. Bust resets your visit.' },
  'darts-cricket': { d: 'darts', name: 'Cricket', desc: 'Close 15–20 and the bull with three marks each. Score on numbers your rival has not closed.' },
  'darts-shanghai': { d: 'darts', name: 'Shanghai', desc: 'Round N: only N counts. Single, double and triple of N in one visit is a Shanghai: instant win.' },
  'axes-classic': { d: 'axes', name: 'Classic Ten', desc: 'Ten throws each. Bull 6, rings 4-3-2-1. The axe must spin right to stick: mind the power sweet spot.' },
  'axes-killshot': { d: 'axes', name: 'Killshot', desc: 'Like Classic, but you may call a killshot (K) for the blue dots: 8 points, or 0 if you miss them.' },
  'knives-bull': { d: 'knives', name: 'Bullseye Log', desc: 'Six knives each into the log: 10 at the centre, 8-6-4-2 outwards. Too much or too little spin and it bounces.' },
  'knives-balloons': { d: 'knives', name: 'Balloon Pop', desc: 'Pop as many balloons as you can with your knives. Gold balloons are worth triple.' },
  'knives-wheel': { d: 'knives', name: 'Wheel of Fate', desc: 'The wheel spins! Hit high segments and never the straw dummy (-25).' },
  'archery-target': { d: 'archery', name: 'Target Round', desc: 'Ends of three arrows at a FITA face: 10 to 1, inner ten is an X. Watch the wind.' },
  'archery-gallery': { d: 'archery', name: 'Shooting Gallery', desc: 'Tin ducks glide across three rails. Lead your shot. Gold ducks are worth 50.' },
  'balls-holes': { d: 'balls', name: 'Hole Board', desc: 'Toss balls into the holes. The small top holes are worth the most; rims can bounce in or out.' },
  'balls-cans': { d: 'balls', name: 'Can Alley', desc: 'Knock the cans off the shelf. Clear a whole pyramid for a bonus. Throw hard!' },
  'pentathlon': { d: 'mixed', name: 'Pentathlon', desc: 'The Grand Marshal\'s challenge: one round of every discipline. Win the most rounds.' },
};

// discipline, mode, venue, opponent, rounds/throws, extra
const L = (mode, venue, opp, extra = {}) => ({ mode, venue, opp, ...extra });
const RAW = [
  L('darts-countup', 'pub', 'tom', { rounds: 4 }),
  L('balls-holes', 'tivoli', 'lisa', { rounds: 2 }),
  L('axes-classic', 'barn', 'hank', { throws: 6 }),
  L('knives-bull', 'pub', 'mia', { rounds: 2 }),
  L('archery-target', 'range', 'erik', { rounds: 3, dist: 18 }),
  L('darts-clock', 'club', 'vex', { upTo: 10 }),
  L('balls-cans', 'park', 'kiki', { rounds: 2 }),
  L('knives-balloons', 'tivoli', 'sven', { rounds: 2 }),
  L('darts-301', 'pub', 'fiona'),
  L('axes-killshot', 'barn', 'bjorn', { throws: 8, boss: true }),
  L('archery-gallery', 'tivoli', 'priya', { rounds: 2 }),
  L('darts-cricket', 'pub', 'tom', { short: true }),
  L('knives-wheel', 'tivoli', 'sven', { rounds: 2 }),
  L('axes-killshot', 'range', 'ole', { throws: 8 }),
  L('balls-holes', 'park', 'gus', { rounds: 3 }),
  L('darts-shanghai', 'tivoli', 'nova', { rounds: 7 }),
  L('archery-target', 'range', 'wren', { rounds: 3, dist: 30 }),
  L('knives-balloons', 'park', 'kiki', { rounds: 2 }),
  L('darts-501', 'pub', 'fiona'),
  L('knives-wheel', 'tivoli', 'lame', { rounds: 3, boss: true }),
  L('axes-classic', 'park', 'bruno', { throws: 10 }),
  L('balls-cans', 'tivoli', 'lisa', { rounds: 3 }),
  L('darts-cricket', 'park', 'vex'),
  L('archery-gallery', 'park', 'priya', { rounds: 3 }),
  L('knives-wheel', 'club', 'nova', { rounds: 3 }),
  L('darts-clock', 'barn', 'rosa', { upTo: 20 }),
  L('axes-killshot', 'barn', 'hank', { throws: 10 }),
  L('balls-holes', 'pub', 'gus', { rounds: 3 }),
  L('archery-target', 'barn', 'erik', { rounds: 4, dist: 50 }),
  L('archery-target', 'range', 'ingrid', { rounds: 4, dist: 50, boss: true }),
  L('darts-501', 'club', 'nova'),
  L('knives-balloons', 'barn', 'rosa', { rounds: 3 }),
  L('axes-classic', 'tivoli', 'bruno', { throws: 10 }),
  L('archery-gallery', 'tivoli', 'wren', { rounds: 3 }),
  L('balls-cans', 'club', 'vex', { rounds: 3 }),
  L('darts-shanghai', 'pub', 'fiona', { rounds: 7 }),
  L('knives-wheel', 'park', 'mia', { rounds: 3 }),
  L('archery-target', 'range', 'wren', { rounds: 4, dist: 70 }),
  L('axes-killshot', 'range', 'bjorn', { throws: 10 }),
  L('pentathlon', 'arena', 'marshal', { boss: 'mega' }),
];

export const LEVELS = RAW.map((l, i) => {
  const n = i + 1, m = MODES[l.mode];
  return { n, ...l, discipline: m.d, modeName: m.name, desc: m.desc, skill: 0.25 + (n / 40) * 0.7 + (l.boss ? 0.1 : 0) };
});
export const getLevel = (n) => LEVELS[Math.max(0, Math.min(39, n - 1))];

export const BOSS_INTROS = {
  bjorn: { title: 'THE BARNSTORMER', lines: ['*The barn doors burst open. Hay swirls in the lantern light.*', 'BJØRN: Who dares throw axes in MY barn?', 'BJØRN: Ten throws. If you miss, you muck out the stables for a year!', 'BJØRN: And beware... when Bjørn stomps, the whole barn SHAKES.'] },
  lame: { title: 'QUEEN OF THE KNIFE WHEEL', lines: ['*A drumroll. A spotlight. Rose petals fall from nowhere.*', 'MADAME LAMÉ: Bonsoir, little thrower. Welcome to my wheel.', 'MADAME LAMÉ: The dummy, Gustav, has survived four hundred performances.', 'MADAME LAMÉ: Do not make him nervous. And do not blink: my wheel spins faster for guests.'] },
  ingrid: { title: 'THE HUNTMASTER', lines: ['*Mist rolls over the range. A raven calls. An arrow thuds into the centre of the far target.*', 'INGRID: You made it this far. The wind brought you.', 'INGRID: Fifty metres. Four ends. My gusts will test your patience.', 'INGRID: Breathe. Or don\'t. The forest does not care.'] },
  marshal: { title: 'GRAND MARSHAL VON BULLSEYE', lines: ['*Trumpets. Banners unfurl. Forty thousand fans roar in the Grand Arena.*', 'THE MARSHAL: So. The pub darts amateur who beat my three champions.', 'THE MARSHAL: Darts, axes, knives, arrows and balls. Five rounds. One champion.', 'THE MARSHAL: I have NEVER lost. Prepare to be... outmarshalled!'] },
};
