// DOM user interface: menus, settings, level map, results, top 10, HUD.
import { settings, saveSettings, resetSettings, progress, saveProgress, server, DIFFICULTIES, diffById, ACTIONS, DEFAULT_KEYS, THEMES, VIEWS, xpForRank, PLAYER_LOOK_DEFAULT } from '../core/store.js';
import { captureNextKey, keyLabel, isTouch, onAction, touchActivity } from '../core/input.js';
import { sfx, applyVolumes, initAudio } from '../core/audio.js';
import { Actor, drawPortrait } from '../art/character.js';
import { CAST, OPPONENT_POOL, playerSpec } from '../art/cast.js';
import { VENUES } from '../art/venues.js';
import { LEVELS, DISCIPLINES, MODES } from '../game/levels.js';
import { fmt } from '../core/util.js';
import { t, LANGS, setLang } from '../core/i18n.js';
import { mountFlags, showFlags } from './langflags.js';

let app, opts, root, hudEl, cur = null, data = null, stack = [];
const $ = (s, el = root) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const current = () => cur;
export let savedView = null;

export function init(a, o) {
  app = a; opts = o; root = document.getElementById('screens'); hudEl = document.getElementById('hud');
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onInput);
  root.addEventListener('pointerover', (e) => { if (e.target.closest('button') && e.pointerType === 'mouse') sfx('hover'); });
  setupHud();
  mountFlags(Object.fromEntries(LANGS.map((l) => [l.id, l.name])), (id) => { sfx('click'); settings.lang = id; saveSettings(); changeLang(); });
  onAction((act, down, ev) => {
    if (!down || !cur) return;
    if (act === 'pause' && cur !== 'splash' && cur !== 'pause' && cur !== 'nameEntry') { back(); return; }
    if (act === 'pause' && cur === 'pause') { app.setPaused(false); return; }
    if (cur === 'splash' && (act === 'any' || act === 'pointer')) { if (ev && ev.target && ev.target.tagName === 'INPUT') return; startFromSplash(); return; }
    // keyboard / gamepad menu navigation
    if (['up', 'down', 'left', 'right'].includes(act) && !(document.activeElement && document.activeElement.tagName === 'INPUT')) navigate(act);
  });
}
function startFromSplash() { if (cur !== 'splash') return; initAudio(); sfx('click'); app.start(); }

function navigate(dir) {
  const items = [...root.querySelectorAll('.screen:not([hidden]) button:not([disabled]), .screen:not([hidden]) select, .screen:not([hidden]) input')].filter((e) => e.offsetParent);
  if (!items.length) return;
  const a = document.activeElement, i = items.indexOf(a);
  if (i < 0) { items[0].focus(); return; }
  if (a.type === 'range' && (dir === 'left' || dir === 'right')) return;
  if (a.tagName === 'SELECT' && (dir === 'left' || dir === 'right')) return;
  const r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bd = 1e9;
  for (const e of items) {
    if (e === a) continue;
    const q = e.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, dx = x - cx, dy = y - cy;
    const ok = dir === 'up' ? dy < -4 : dir === 'down' ? dy > 4 : dir === 'left' ? dx < -4 : dx > 4;
    if (!ok) continue;
    const d = (dir === 'up' || dir === 'down') ? Math.abs(dy) + Math.abs(dx) * 2.5 : Math.abs(dx) + Math.abs(dy) * 2.5;
    if (d < bd) { bd = d; best = e; }
  }
  (best || items[(i + (dir === 'down' || dir === 'right' ? 1 : -1) + items.length) % items.length]).focus();
  sfx('hover');
}

export function show(name, d = null) {
  if (cur && cur !== name && !['pause'].includes(name)) stack.push(cur);
  if (stack.length > 12) stack.shift();
  cur = name; data = d;
  root.innerHTML = `<section class="screen screen-${name}">${SCREENS[name](d)}</section>`;
  root.hidden = false;
  showFlags(true);
  AFTER[name]?.(d);
  const f = root.querySelector('[autofocus]') || root.querySelector('.screen button:not([disabled])');
  if (f && !isTouch()) setTimeout(() => f.focus({ preventScroll: true }), 30);
  touchActivity();
}
export function hide() { cur = null; root.innerHTML = ''; root.hidden = true; showFlags(false); }
// Use settings.lang at once: HUD and the current screen, keeping the settings tab and typed text.
function changeLang() {
  setLang(settings.lang); setupHud(); app.match?.pushHud();
  if (!cur) return;
  const tab = $('.tab.sel')?.dataset.id, typed = [...root.querySelectorAll('input[id]')].map((i) => [i.id, i.value]);
  show(cur, data);
  if (cur === 'settings') $(`.tab[data-id="${tab}"]`).click();
  for (const [id, v] of typed) document.getElementById(id).value = v;
}
function back() {
  sfx('click');
  if (cur === 'title') return;
  const map = { map: 'title', scores: 'title', settings: stack.includes('pause') ? null : 'title', help: 'title', newGame: 'title', freePlay: 'title', character: 'settings', levelInfo: 'map', result: 'map', freeResult: 'freePlay' };
  if (cur === 'settings' && app.paused) return show('pause');
  if (cur === 'pause') return app.setPaused(false);
  const target = map[cur] || 'title';
  show(target);
}
export function toast(msg, ms = 2200) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('on'), ms);
}

// ---------------------------------------------------------------- screens
const logo = () => `<h1 class="logo"><span class="l1">ARROWS</span><span class="amp">'n</span><span class="l2">AXES</span></h1>`;
const btn = (act, label, cls = '', extra = '') => `<button class="btn ${cls}" data-act="${act}" ${extra}>${label}</button>`;

const SCREENS = {
  splash: () => `<div class="center-col">${logo()}<p class="tag">${t('Darts · Axes · Knives · Archery · Ball games')}</p>
    <button class="btn big pulse" data-act="start" autofocus>${isTouch() ? t('Tap to start') : t('Press any key to start')}</button>
    <p class="dim small">v${esc(server.version)} · ${opts.framed ? t('arcade mode') : t('standalone')}</p></div>`,
  title: () => {
    const run = progress.run;
    return `<div class="center-col">${logo()}<p class="tag">${t('Forty challenges · four bosses · one champion')}</p>
      <nav class="menu">
        ${run ? btn('continue', `${t('Continue campaign')} <small>${t('Level {n}', { n: run.unlocked })} · ${esc(t(diffById(run.difficulty).name))} · ♥${run.lives}</small>`, 'primary') : ''}
        ${btn('newGame', t('New campaign'), run ? '' : 'primary')}
        ${btn('freePlay', t('Free play'))}
        ${btn('scores', t('Top 10'))}
        ${btn('settings', t('Settings'))}
        ${btn('help', t('How to play'))}
        ${btn('demo', t('Watch demo'))}
        ${opts.framed ? btn('arcadeExit', t('Exit to arcade'), 'ghost') : ''}
      </nav></div>`;
  },
  newGame: () => `<div class="panel wide"><h2>${t('New campaign')}</h2>
      <label class="field">${t('Your name')} <input id="pname" maxlength="16" value="${esc(settings.playerName)}" placeholder="${t('Champion')}" autocomplete="nickname"></label>
      <h3>${t('Difficulty')}</h3><div class="grid diffs">${DIFFICULTIES.map((d) => `<button class="card diff ${settings.difficulty === d.id ? 'sel' : ''}" data-act="pickDiff" data-id="${d.id}"><b>${t(d.name)}</b><small>${t('♥ {n} lives · score ×{m}', { n: d.lives, m: d.mult })}${d.assist ? ' · ' + t('aim assist') : ''}</small></button>`).join('')}</div>
      ${progress.run ? `<p class="warn">${t('Starting a new campaign replaces your current one.')}</p>` : ''}
      <div class="row">${btn('character', t('Customise character'))}${btn('back', t('Back'), 'ghost')}${btn('beginCampaign', t('Start!'), 'primary')}</div></div>`,
  character: () => {
    const L = settings.look;
    const opt = (k, list) => `<select data-look="${k}">${list.map(([v, n]) => `<option value="${v}" ${L[k] === v ? 'selected' : ''}>${t(n)}</option>`).join('')}</select>`;
    const col = (k) => `<input type="color" data-look="${k}" value="${L[k]}">`;
    return `<div class="panel wide char"><h2>${t('Your thrower')}</h2><div class="char-grid">
      <canvas id="charPreview" width="420" height="560"></canvas>
      <div class="char-opts">
        <label>${t('Body')} ${opt('gender', [['m', 'Broad'], ['f', 'Slim']])}</label>
        <label>${t('Skin')} ${col('skin')}</label>
        <label>${t('Hair')} ${opt('hair', [['quiff', 'Quiff'], ['short', 'Short'], ['buzz', 'Buzz'], ['bald', 'Bald'], ['long', 'Long'], ['wavy', 'Wavy'], ['ponytail', 'Ponytail'], ['bun', 'Bun'], ['bob', 'Bob'], ['curly', 'Curly'], ['afro', 'Afro'], ['mohawk', 'Mohawk'], ['braids', 'Braids'], ['slick', 'Slicked']])}</label>
        <label>${t('Hair colour')} ${col('hairColor')}</label>
        <label>${t('Beard')} ${opt('beard', [['none', 'None'], ['stubble', 'Stubble'], ['goatee', 'Goatee'], ['full', 'Full'], ['viking', 'Viking']])}</label>
        <label>${t('Eyes')} ${col('eyes')}</label>
        <label>${t('Top')} ${opt('top', [['flannel', 'Flannel'], ['tee', 'T-shirt'], ['hoodie', 'Hoodie'], ['vest', 'Waistcoat'], ['jacket', 'Jacket'], ['leather', 'Leather'], ['tank', 'Tank top'], ['suit', 'Suit']])}</label>
        <label>${t('Top colour')} ${col('topColor')}</label>
        <label>${t('Accent')} ${col('topColor2')}</label>
        <label>${t('Trousers')} ${col('pants')}</label>
        <label>${t('Shoes')} ${col('shoes')}</label>
        <label>${t('Hat')} ${opt('hat', [['none', 'None'], ['cap', 'Cap'], ['beanie', 'Beanie'], ['cowboy', 'Cowboy'], ['beret', 'Beret'], ['tophat', 'Top hat'], ['ranger', 'Ranger'], ['bandana', 'Bandana']])}</label>
      </div></div>
      <div class="row">${btn('randomLook', t('Randomise'))}${btn('resetLook', t('Reset'), 'ghost')}${btn('back', t('Done'), 'primary')}</div></div>`;
  },
  map: () => {
    const run = progress.run;
    if (!run) return SCREENS.title();
    const need = xpForRank(run.rank), prevNeed = run.rank > 1 ? xpForRank(run.rank - 1) : 0;
    const xpPct = Math.max(0, Math.min(100, ((run.xp - prevNeed) / (need - prevNeed)) * 100));
    return `<div class="panel full map"><div class="map-head">
        <div class="stat-card"><b>${esc(settings.playerName || t('You'))}</b><small>${t('Rank {n}', { n: run.rank })} · ${esc(t(diffById(run.difficulty).name))}</small>
          <div class="bar xp"><i style="width:${xpPct}%"></i><span>XP ${fmt(run.xp)} / ${fmt(need)}</span></div>
          <div class="bar sta"><i style="width:${run.stamina}%"></i><span>${t('Stamina')} ${run.stamina}</span></div>
          <div class="bar str"><i style="width:${run.strength}%"></i><span>${t('Strength')} ${run.strength}</span></div></div>
        <div class="stat-card"><b class="big-num">${fmt(run.score)}</b><small>${t('score')}</small><b class="lives">${'♥'.repeat(Math.max(0, Math.min(run.lives, 10)))}</b><small>${t('lives · {n} wins', { n: run.wins })}</small></div>
        <div class="row">${btn('back', t('Menu'), 'ghost')}${btn('play', t('Play level {n}', { n: run.level }), 'primary', 'autofocus')}</div></div>
      <div class="levels">${LEVELS.map((l) => {
        const locked = l.n > run.unlocked, done = run.best[l.n] !== undefined;
        return `<button class="lvl ${l.boss ? 'boss' : ''} ${l.boss === 'mega' ? 'mega' : ''} ${done ? 'done' : ''} ${l.n === run.level ? 'cur' : ''}" data-act="levelInfo" data-n="${l.n}" ${locked ? 'disabled' : ''}>
          <span class="n">${l.n}</span><span class="ic">${DISCIPLINES[l.discipline]?.icon || '🏆'}</span>
          <span class="mn">${esc(l.boss ? t(l.boss === 'mega' ? 'MEGABOSS' : 'BOSS') : t(l.modeName))}</span><span class="vn">${esc(t(VENUES[l.venue].short))}</span>${locked ? '<span class="lock">🔒</span>' : done ? '<span class="tick">✓</span>' : ''}</button>`;
      }).join('')}</div></div>`;
  },
  levelInfo: (n) => {
    const l = LEVELS[n - 1], o = CAST[l.opp];
    return `<div class="panel wide info"><h2>${t('Level {n}', { n: l.n })}${l.boss ? ` · <span class="bossword">${t(l.boss === 'mega' ? 'MEGABOSS' : 'BOSS')}</span>` : ''}</h2>
      <div class="vs"><canvas class="pt" data-who="player" width="200" height="200"></canvas><span class="vsword">${t('VS')}</span><canvas class="pt" data-who="${l.opp}" width="200" height="200"></canvas></div>
      <p class="opp"><b>${esc(o.name)}</b><br><small>${esc(t(o.title || ''))}</small></p>
      <h3>${DISCIPLINES[l.discipline]?.icon || '🏆'} ${esc(t(l.modeName))} · ${esc(t(VENUES[l.venue].name))}</h3>
      <p>${esc(t(l.desc))}</p>
      <div class="row">${btn('back', t('Back'), 'ghost')}${btn('playN', t('Throw!'), 'primary', `data-n="${l.n}" autofocus`)}</div></div>`;
  },
  result: ({ level, res, gains, run }) => `<div class="panel wide result ${res.win ? 'win' : 'lose'}">
      <h2>${res.win ? t('Victory!') : res.draw ? t('A draw') : t('Defeat')}</h2>
      <p class="score-line">${esc(res.score[0])} — ${esc(res.score[1])}</p>
      <ul class="gains">
        <li>${t('Score')} <b>+${fmt(gains.score)}</b> <small>${t('total')} ${fmt(run.score)}</small></li>
        ${res.win ? `<li>XP <b>+${fmt(gains.xp)}</b>${gains.rankUp ? ` <em>${t('RANK UP')} → ${run.rank}</em>` : ''}</li>
        <li>${t('Stamina')} <b>+${gains.stamina}</b> <div class="bar sta"><i style="width:${run.stamina}%"></i></div></li>
        <li>${t('Strength')} <b>+${gains.strength}</b> <div class="bar str"><i style="width:${run.strength}%"></i></div></li>` : ''}
        ${gains.life > 0 ? `<li>${t('Boss bonus')} <b>${t('+1 life ♥')}</b></li>` : ''}${gains.life < 0 ? `<li>${t('Lost a life')} <b>${t('♥ {n} left', { n: run.lives })}</b></li>` : ''}
      </ul>
      <div class="row">${btn('map', t('Level map'), 'ghost')}${res.win ? (level.n < 40 ? btn('playN', t('Next: level {n}', { n: level.n + 1 }), 'primary', `data-n="${level.n + 1}" autofocus`) : '') : btn('playN', t('Try again'), 'primary', `data-n="${level.n}" autofocus`)}</div></div>`,
  freeResult: ({ res }) => `<div class="panel result ${res.win ? 'win' : 'lose'}"><h2>${res.win ? t('You win!') : res.draw ? t('Draw') : t('You lose')}</h2><p class="score-line">${esc(res.score[0])} — ${esc(res.score[1])}</p>
      <div class="row">${btn('title', t('Menu'), 'ghost')}${btn('freeAgain', t('Play again'), 'primary', 'autofocus')}${btn('freePlay', t('Change game'))}</div></div>`,
  nameEntry: ({ reason, run }) => `<div class="panel">
      <h2>${reason === 'champion' ? '🏆 ' + t('Champion!') : t('Game over')}</h2>
      <p>${t('Final score')} <b class="big-num">${fmt(run.score)}</b><br><small>${t('Reached level {n} on {d}', { n: run.level, d: esc(t(diffById(run.difficulty).name)) })}</small></p>
      <label class="field">${t('Name for the Top 10')} <input id="hsname" maxlength="16" value="${esc(settings.playerName || '')}" autofocus></label>
      <div class="row">${btn('skipScore', t('Skip'), 'ghost')}${btn('submitScore', t('Submit score'), 'primary')}</div><p id="submitMsg" class="dim"></p></div>`,
  scores: () => `<div class="panel wide"><h2>${t('Top 10')}</h2>
      <div class="tabs">${[['all', 'All'], ...DIFFICULTIES.map((d) => [d.id, d.name])].map(([id, n]) => `<button class="tab ${id === 'all' ? 'sel' : ''}" data-act="scoreTab" data-id="${id}">${t(n)}</button>`).join('')}</div>
      <table class="scores"><thead><tr><th>#</th><th>${t('Name')}</th><th>${t('Score')}</th><th>${t('Level')}</th><th>${t('Difficulty')}</th><th>${t('Date')}</th></tr></thead><tbody id="scoreRows"><tr><td colspan="6">${t('Loading…')}</td></tr></tbody></table>
      <div class="row">${btn('back', t('Back'), 'primary', 'autofocus')}</div></div>`,
  settings: () => {
    const s = settings;
    return `<div class="panel wide settings"><h2>${t('Settings')}</h2>
      <div class="tabs">${btn('stab', t('Game'), 'tab sel', 'data-id="game"')}${btn('stab', t('Audio'), 'tab', 'data-id="audio"')}${btn('stab', t('Controls'), 'tab', 'data-id="controls"')}${btn('stab', t('Look &amp; theme'), 'tab', 'data-id="look"')}</div>
      <div class="stab-body" data-tab="game">
        <label class="field">${t('Player name')} <input data-set="playerName" maxlength="16" value="${esc(s.playerName)}"></label>
        <label class="field">${t('Language')} <select data-set="lang"><option value="auto" ${s.lang === 'auto' ? 'selected' : ''}>${t('Automatic (browser)')}</option>${LANGS.map((l) => `<option value="${l.id}" ${s.lang === l.id ? 'selected' : ''}>${l.name}</option>`).join('')}</select></label>
        <label class="field">${t('Default difficulty')} <select data-set="difficulty">${DIFFICULTIES.map((d) => `<option value="${d.id}" ${s.difficulty === d.id ? 'selected' : ''}>${t(d.name)}</option>`).join('')}</select></label>
        <label class="field">${t('Camera view')} <select data-set="view">${VIEWS.map((v) => `<option value="${v.id}" ${s.view === v.id ? 'selected' : ''}>${t(v.name)}</option>`).join('')}</select></label>
        <p class="dim small">${VIEWS.map((v) => `<b>${t(v.name)}</b>: ${t(v.desc)}`).join('<br>')}<br>${t('Switch during a match with {k} or the 👁 button.', { k: esc(keyLabel(s.keys.view[0])) })}</p>
        <label class="field">${t('Graphics quality')} <select data-set="quality">${[['high', 'High (4K ready)'], ['medium', 'Medium'], ['low', 'Low (battery saver)']].map(([v, n]) => `<option value="${v}" ${s.quality === v ? 'selected' : ''}>${t(n)}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" data-set="reducedMotion" ${s.reducedMotion ? 'checked' : ''}> ${t('Reduced motion (no screen shake)')}</label>
        <label class="check"><input type="checkbox" data-set="showHints" ${s.showHints ? 'checked' : ''}> ${t('Show hints')}</label>
        <label class="check"><input type="checkbox" data-set="autoAdvance" ${s.autoAdvance ? 'checked' : ''}> ${t('Auto-advance cutscene dialogue')}</label>
        <label class="check"><input type="checkbox" data-set="vibrate" ${s.vibrate ? 'checked' : ''}> ${t('Vibration on phones')}</label>
        <label class="field">${t('Aim sensitivity')} <input type="range" min="0.4" max="2" step="0.1" data-set="aimSensitivity" value="${s.aimSensitivity}"></label>
      </div>
      <div class="stab-body" data-tab="audio" hidden>
        <label class="field">${t('Music')} <input type="range" min="0" max="100" data-set="music" value="${s.music}"></label>
        <label class="field">${t('Sound effects')} <input type="range" min="0" max="100" data-set="sfx" value="${s.sfx}"></label>
        <div class="row">${btn('testSfx', t('Test sound'))}</div>
      </div>
      <div class="stab-body" data-tab="controls" hidden>
        <table class="keys"><tbody>${ACTIONS.map(([a, n]) => `<tr><td>${esc(t(n))}</td>${[0, 1].map((i) => `<td><button class="key" data-act="rebind" data-a="${a}" data-i="${i}">${esc(keyLabel(s.keys[a][i]))}</button></td>`).join('')}</tr>`).join('')}</tbody></table>
        <p class="dim small">${t('Click a key, then press the new key. Gamepad: stick/D-pad aim, A or RT throw, X killshot, RB view, Start pause. Mouse: move to aim, hold left button to charge. Touch: drag to aim, hold THROW.')}</p>
        <div class="row">${btn('resetKeys', t('Reset keys'), 'ghost')}</div>
      </div>
      <div class="stab-body" data-tab="look" hidden>
        <div class="grid themes">${Object.entries(THEMES).map(([id, th]) => `<button class="card theme ${s.theme === id ? 'sel' : ''}" data-act="theme" data-id="${id}" style="--a:${th.accent};--b:${th.panel};--c:${th.accent2}"><i></i><b>${esc(t(th.name))}</b></button>`).join('')}</div>
        <div class="row">${btn('character', t('Customise your character'))}</div>
      </div>
      <div class="row">${btn('resetAll', t('Reset all'), 'ghost')}${btn('back', t('Done'), 'primary')}</div></div>`;
  },
  help: () => `<div class="panel wide help"><h2>${t('How to play')}</h2>
      <div class="cols">
        <div><h3>${t('Aim &amp; throw')}</h3><p>${t('Move the crosshair onto the target. Your aim sways: more <b>stamina</b> means less sway. Hold <b>Throw</b> to charge, release in the <b style="color:var(--good)">green zone</b>. Too weak and you throw low, too hard and you throw high. More <b>strength</b> widens the green zone.')}</p>
          <p>${t('<b>Axes and knives</b> must spin the right amount: outside the green zone they bounce off. <b>Archery</b>: hold to draw, release before your arm shakes. Watch the wind.')}</p></div>
        <div><h3>${t('Campaign')}</h3><p>${t('40 levels across the pub, Tivoli, the amusement park, the club, the barn and the target range. Bosses at levels 10, 20 and 30, the megaboss at 40. Every win gives <b>XP</b>, <b>stamina</b> and <b>strength</b>; bosses give an extra life. Lose all lives and the run is over: enter the Top 10!')}</p></div>
        <div><h3>${t('Darts rules')}</h3><ul>${Object.entries(MODES).filter(([, m]) => m.d === 'darts').map(([, m]) => `<li><b>${t(m.name)}</b>: ${esc(t(m.desc))}</li>`).join('')}</ul></div>
        <div><h3>${t('Other disciplines')}</h3><ul>${Object.entries(MODES).filter(([, m]) => m.d !== 'darts').map(([, m]) => `<li><b>${t(m.name)}</b>: ${esc(t(m.desc))}</li>`).join('')}</ul></div>
        <div><h3>${t('Views')}</h3><p>${VIEWS.map((v) => `<b>${t(v.name)}</b>: ${t(v.desc)}`).join('<br>')}</p></div>
        <div><h3>${t('Controls')}</h3><p>${ACTIONS.map(([a, n]) => `${esc(t(n))}: <kbd>${esc(keyLabel(settings.keys[a][0]))}</kbd>`).join(' · ')}</p></div>
      </div><div class="row">${btn('back', t('Back'), 'primary', 'autofocus')}</div></div>`,
  pause: () => `<div class="panel"><h2>${t('Paused')}</h2><nav class="menu">
      ${btn('resume', t('Resume'), 'primary', 'autofocus')}${btn('cycleView', `${t('Camera')}: ${esc(t(VIEWS.find((v) => v.id === (app.match?.view || settings.view))?.name))}`)}
      ${btn('settings', t('Settings'))}${btn('quit', t('Quit match'), 'ghost')}${opts.framed ? btn('arcadeExit', t('Exit to arcade'), 'ghost') : ''}</nav></div>`,
  freePlay: () => {
    const f = freeSel;
    const modes = Object.entries(MODES).filter(([, m]) => m.d === f.d);
    return `<div class="panel wide free"><h2>${t('Free play')}</h2>
      <h3>${t('Discipline')}</h3><div class="grid">${Object.entries(DISCIPLINES).map(([id, d]) => `<button class="card ${f.d === id ? 'sel' : ''}" data-act="fd" data-id="${id}"><span class="ic">${d.icon}</span><b>${t(d.name)}</b></button>`).join('')}</div>
      <h3>${t('Rules')}</h3><div class="grid">${modes.map(([id, m]) => `<button class="card ${f.mode === id ? 'sel' : ''}" data-act="fm" data-id="${id}" title="${esc(t(m.desc))}"><b>${t(m.name)}</b></button>`).join('')}</div>
      <p class="dim">${esc(t(MODES[f.mode]?.desc || ''))}</p>
      <div class="cols3"><label class="field">${t('Venue')} <select id="fvenue">${Object.entries(VENUES).filter(([id]) => id !== 'arena').map(([id, v]) => `<option value="${id}" ${f.venue === id ? 'selected' : ''}>${t(v.name)}</option>`).join('')}</select></label>
      <label class="field">${t('Opponent')} <select id="fopp">${[...OPPONENT_POOL, 'bjorn', 'lame', 'ingrid', 'marshal'].map((id) => `<option value="${id}" ${f.opp === id ? 'selected' : ''}>${esc(CAST[id].name)}</option>`).join('')}</select></label>
      <label class="field">${t('Difficulty')} <select id="fdiff">${DIFFICULTIES.map((d) => `<option value="${d.id}" ${f.diff === d.id ? 'selected' : ''}>${t(d.name)}</option>`).join('')}</select></label></div>
      <div class="row">${btn('back', t('Back'), 'ghost')}${btn('freeGo', t('Play'), 'primary')}</div></div>`;
  },
};
const freeSel = { d: 'darts', mode: 'darts-501', venue: 'pub', opp: 'fiona', diff: settings.difficulty };

const AFTER = {
  character: () => drawCharPreview(),
  levelInfo: (n) => { for (const c of root.querySelectorAll('canvas.pt')) { const w = c.dataset.who; const a = new Actor(w === 'player' ? playerSpec(settings.look, settings.playerName) : CAST[w]); if (w !== 'player') a.setExpr('smug'); drawPortrait(c.getContext('2d'), a, 0, 0, 200, 200, w === 'player' ? ['#1a3a5a', '#0a1a2a'] : ['#5a1a1a', '#1a0a0a']); } void n; },
  scores: () => loadScores('all'),
  result: (d) => { if (!d.heard) sfx(d.res.win ? 'levelUp' : 'miss'); d.heard = true; },
};
let previewActor = null, previewRaf = 0;
function drawCharPreview() {
  const c = document.getElementById('charPreview'); if (!c) { cancelAnimationFrame(previewRaf); return; }
  previewActor = new Actor(playerSpec(settings.look, settings.playerName));
  previewActor.setBase('idle');
  let t0 = performance.now(), k = 0;
  const loop = (now) => {
    const cv = document.getElementById('charPreview'); if (!cv) return;
    const dt = Math.min(0.05, (now - t0) / 1000); t0 = now; k += dt;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, cv.height); gr.addColorStop(0, '#2a3a4a'); gr.addColorStop(1, '#0a1218');
    g.fillStyle = gr; g.fillRect(0, 0, cv.width, cv.height);
    if (Math.floor(k / 3) % 3 === 1) { previewActor.setBase('dart_aim'); previewActor.item = 'dart'; } else if (Math.floor(k / 3) % 3 === 2) { previewActor.setBase('axe_aim'); previewActor.item = 'axe'; } else { previewActor.setBase('hips'); previewActor.item = 'none'; }
    previewActor.update(dt);
    previewActor.x = cv.width * 0.42; previewActor.y = cv.height * 0.97; previewActor.scale = cv.height / 1250; previewActor.facing = 1;
    previewActor.draw(g);
    previewRaf = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(previewRaf); previewRaf = requestAnimationFrame(loop);
}
async function loadScores(diff) {
  const rows = await app.fetchScores(diff);
  const tb = document.getElementById('scoreRows'); if (!tb) return;
  tb.innerHTML = rows.length ? rows.map((e, i) => `<tr class="${i < 3 ? 'top' + (i + 1) : ''}"><td>${i + 1}</td><td>${esc(e.name)}</td><td>${fmt(e.score)}</td><td>${e.level}</td><td>${esc(t(diffById(e.difficulty).name))}</td><td>${esc((e.date || '').slice(0, 10))}</td></tr>`).join('')
    : `<tr><td colspan="6">${t('No scores yet. Be the first!')}</td></tr>`;
}

// ---------------------------------------------------------------- events
function onClick(e) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act; sfx('click');
  switch (act) {
    case 'start': startFromSplash(); break;
    case 'continue': app.continueCampaign(); break;
    case 'newGame': show('newGame'); break;
    case 'pickDiff': settings.difficulty = b.dataset.id; saveSettings(); root.querySelectorAll('.diff').forEach((x) => x.classList.toggle('sel', x === b)); break;
    case 'beginCampaign': { const n = $('#pname')?.value.trim(); if (n) settings.playerName = n; saveSettings(); app.newCampaign(settings.difficulty); break; }
    case 'character': show('character'); break;
    case 'randomLook': randomLook(); show('character'); break;
    case 'resetLook': settings.look = structuredClone(PLAYER_LOOK_DEFAULT); saveSettings(); show('character'); break;
    case 'freePlay': show('freePlay'); break;
    case 'scores': show('scores'); break;
    case 'settings': show('settings'); break;
    case 'help': show('help'); break;
    case 'demo': savedView = settings.view; app.startDemo(); break;
    case 'arcadeExit': app.exitToArcade(); break;
    case 'back': back(); break;
    case 'title': show('title'); break;
    case 'map': show('map'); break;
    case 'play': app.playLevel(progress.run.level); break;
    case 'levelInfo': show('levelInfo', +b.dataset.n); break;
    case 'playN': { const n = +b.dataset.n; if (progress.run && n > progress.run.unlocked) return; app.playLevel(n); break; }
    case 'scoreTab': root.querySelectorAll('.tab').forEach((x) => x.classList.toggle('sel', x === b)); loadScores(b.dataset.id); break;
    case 'stab': root.querySelectorAll('.tab').forEach((x) => x.classList.toggle('sel', x === b)); root.querySelectorAll('.stab-body').forEach((x) => { x.hidden = x.dataset.tab !== b.dataset.id; }); break;
    case 'rebind': b.textContent = t('press a key…'); b.classList.add('wait'); captureNextKey((code) => { const a = b.dataset.a, i = +b.dataset.i; if (code !== 'Escape' || a === 'pause') { for (const k of Object.keys(settings.keys)) settings.keys[k] = settings.keys[k].map((c) => (c === code ? null : c)); settings.keys[a][i] = code; } saveSettings(); show('settings'); root.querySelector('[data-id="controls"]').click(); }); break;
    case 'resetKeys': settings.keys = structuredClone(DEFAULT_KEYS); saveSettings(); show('settings'); root.querySelector('[data-id="controls"]').click(); break;
    case 'theme': settings.theme = b.dataset.id; saveSettings(); app.applyTheme(); show('settings'); root.querySelector('[data-id="look"]').click(); break;
    case 'resetAll': resetSettings(); app.applyTheme(); applyVolumes(); show('settings'); break;
    case 'testSfx': sfx('bull'); setTimeout(() => sfx('woodThunk'), 400); setTimeout(() => sfx('cheer'), 700); break;
    case 'resume': app.setPaused(false); break;
    case 'cycleView': app.match?.cycleView(); show('pause'); break;
    case 'quit': app.quitToMenu(); break;
    case 'fd': freeSel.d = b.dataset.id; freeSel.mode = Object.entries(MODES).find(([, m]) => m.d === freeSel.d)[0]; freeSel.venue = { darts: 'pub', axes: 'barn', knives: 'tivoli', archery: 'range', balls: 'park' }[freeSel.d]; show('freePlay'); break;
    case 'fm': freeSel.mode = b.dataset.id; show('freePlay'); break;
    case 'freeGo': case 'freeAgain': {
      if (act === 'freeGo') { freeSel.venue = $('#fvenue').value; freeSel.opp = $('#fopp').value; freeSel.diff = $('#fdiff').value; }
      const lv = { n: 12, mode: freeSel.mode, venue: freeSel.venue, opp: freeSel.opp, discipline: MODES[freeSel.mode].d, modeName: MODES[freeSel.mode].name, desc: MODES[freeSel.mode].desc, skill: 0.6, rounds: undefined, throws: 8, dist: 30, upTo: 10, short: true };
      app.freePlay(lv, freeSel.diff); break;
    }
    case 'submitScore': case 'skipScore': {
      const run = progress.run;
      const done = () => { progress.run = null; saveProgress(); show('scores'); };
      if (act === 'skipScore') return done();
      const name = ($('#hsname')?.value || '').trim() || t('Anonymous');
      settings.playerName = name; saveSettings();
      b.disabled = true;
      app.submitScore(name, run, 'campaign').then((r) => { const m = $('#submitMsg'); if (m) m.textContent = r.accepted ? t('You placed #{n}!', { n: r.rank }) : (r.error || t('Not in the top 10 this time.')); setTimeout(done, 1400); });
      break;
    }
    default: break;
  }
}
function onInput(e) {
  const el = e.target;
  if (el.dataset.set) {
    const k = el.dataset.set;
    settings[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
    saveSettings();
    if (k === 'music' || k === 'sfx') applyVolumes();
    if (k === 'reducedMotion') app.applyTheme();
    if (k === 'view' && app.match) app.match.view = settings.view;
    if (k === 'lang') changeLang();
  }
  if (el.dataset.look) { settings.look[el.dataset.look] = el.value; saveSettings(); if (previewActor) previewActor.spec = playerSpec(settings.look, settings.playerName); }
}
function randomLook() {
  const p = (a) => a[Math.floor(Math.random() * a.length)];
  settings.look = {
    gender: p(['m', 'f']), skin: p(['#f6d8c4', '#e8b48c', '#d9a27a', '#b88058', '#8a5a3a', '#5a3a2a']), hair: p(['quiff', 'short', 'long', 'ponytail', 'bun', 'bob', 'curly', 'afro', 'mohawk', 'braids', 'bald', 'wavy']),
    hairColor: p(['#1a1a1a', '#5a3620', '#c8a050', '#b8401a', '#e8e0c8', '#7a4a2a', '#ff3fd2']), beard: p(['none', 'stubble', 'goatee', 'full']), eyes: p(['#3b6ea8', '#4a8a5a', '#5a3a1a', '#2a1408', '#7ab8d8']),
    top: p(['flannel', 'tee', 'hoodie', 'vest', 'jacket', 'leather', 'tank']), topColor: p(['#b0302a', '#2a6ad8', '#2ab86a', '#ffcc33', '#6a2a5a', '#1a1a24', '#e8e0d0']), topColor2: p(['#111111', '#ffffff', '#d8b15a']),
    pants: p(['#33405a', '#2a2a2a', '#5a4a2a', '#3a5a8a']), shoes: p(['#3a2414', '#111111', '#f0f0f0', '#6a3a1a']), hat: p(['none', 'none', 'cap', 'beanie', 'cowboy', 'beret', 'ranger', 'bandana']),
  };
  saveSettings();
}

// ---------------------------------------------------------------- HUD
function setupHud() {
  hudEl.innerHTML = `
    <div class="hud-top">
      <div class="pcard" id="pc0"><canvas width="160" height="160"></canvas><div><b class="nm"></b><span class="sc"></span></div></div>
      <div class="hud-mid"><b id="hudLevel"></b><span id="hudMode"></span><small id="hudStatus"></small></div>
      <div class="pcard right" id="pc1"><div><b class="nm"></b><span class="sc"></span></div><canvas width="160" height="160"></canvas></div>
    </div>
    <div class="hud-buttons"><button id="hbView" title="${t('Switch view')}">👁</button><button id="hbPause" title="${t('Pause')}">❚❚</button></div>
    <div class="hud-hint" id="hudHint"></div>
    <button id="specialBtn" class="touchbtn special" hidden>${t('KILLSHOT')}</button>
    <button id="throwBtn" class="touchbtn throw" hidden>${t('HOLD<br>THROW')}</button>`;
  const tb = document.getElementById('throwBtn');
  const set = (v) => (e) => { e.preventDefault(); if (app.match) app.match.touchThrow = v; };
  tb.addEventListener('pointerdown', set(true)); tb.addEventListener('pointerup', set(false)); tb.addEventListener('pointercancel', set(false)); tb.addEventListener('pointerleave', set(false));
  document.getElementById('specialBtn').addEventListener('click', () => { if (app.match?.rule.canSpecial?.()) { app.match.rule.toggleSpecial(); app.match.pushHud(); } });
  document.getElementById('hbView').addEventListener('click', () => app.match?.cycleView());
  document.getElementById('hbPause').addEventListener('click', () => { if (!app.demo) app.setPaused(true); });
}
export function showHud(on) { hudEl.hidden = !on; }
let lastHud = null;
export function hud(h) {
  lastHud = h;
  for (const i of [0, 1]) {
    const pc = document.getElementById('pc' + i);
    pc.querySelector('.nm').textContent = h.names[i]; pc.querySelector('.sc').textContent = h.scores[i];
    pc.classList.toggle('active', h.side === i);
    const c = pc.querySelector('canvas'); const g = c.getContext('2d'); g.clearRect(0, 0, 160, 160); g.drawImage(h.portraits[i], 0, 0);
  }
  document.getElementById('hudLevel').textContent = h.level.boss ? `${t(h.level.boss === 'mega' ? 'MEGABOSS' : 'BOSS')} · ${t('Level {n}', { n: h.level.n })}` : (h.demo ? t('DEMO') : t('Level {n}', { n: h.level.n }));
  document.getElementById('hudMode').textContent = h.mode;
  document.getElementById('hudStatus').textContent = h.status;
  const touch = isTouch() && h.human;
  document.getElementById('throwBtn').hidden = !touch;
  const sp = document.getElementById('specialBtn'); sp.hidden = !(h.special && h.human && isTouch()); sp.classList.toggle('on', h.special === 'on');
  const hint = document.getElementById('hudHint');
  hint.textContent = settings.showHints && h.human ? (isTouch() ? t('Drag to aim · hold THROW · release in the green') : t('Aim: mouse / {aim} · hold {throw} or click to charge · {view}: view', { aim: aimKeys(), throw: keyLabel(settings.keys.throw[0]), view: keyLabel(settings.keys.view[0]) }) + (h.special ? ' · ' + t('{k}: killshot', { k: keyLabel(settings.keys.special[0]) }) : '')) : '';
}
function aimKeys() {
  const k = settings.keys, a = [k.up[0], k.left[0], k.down[0], k.right[0]];
  return a.every((c) => c && c.startsWith('Arrow')) ? t('arrow keys') : a.map(keyLabel).join('/');
}
export { lastHud };
